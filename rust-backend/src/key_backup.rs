//! Server half of the E2EE PIN key backup.
//!
//! A 6-digit PIN has only a million values, so anything derived from it alone
//! falls to an offline search. From backup v3 the app mixes its PIN-derived
//! key with a random 32-byte share that the server keeps sealed under
//! `KEY_BACKUP_SECRET` and returns only after a correct, rate-limited PIN
//! check. The PIN verifier is keyed with the same secret before Argon2id. A
//! copy of the database (bundle, verifier, sealed share) is then not enough
//! to test PINs or to open a backup; whoever also holds the secret still can,
//! which only a hardware enclave would prevent.
//!
//! The secret must never be rotated without re-sealing existing shares:
//! losing it makes every v3 backup unrecoverable (peer recovery still works).
use anyhow::Context;
use ring::{
    aead, hmac,
    rand::{SecureRandom, SystemRandom},
};

use crate::error::ApiError;

pub const SHARE_LEN: usize = 32;
const NONCE_LEN: usize = 12;
const SEALED_LEN: usize = NONCE_LEN + SHARE_LEN + 16;

pub struct KeyBackupSecret {
    seal: aead::LessSafeKey,
    verifier: hmac::Key,
}

impl KeyBackupSecret {
    pub fn new(secret: &[u8]) -> anyhow::Result<Self> {
        anyhow::ensure!(
            secret.len() >= 32,
            "KEY_BACKUP_SECRET must hold at least 32 random bytes"
        );
        // Independent subkeys: the sealing key never doubles as the verifier key.
        let root = hmac::Key::new(hmac::HMAC_SHA256, secret);
        let seal = hmac::sign(&root, b"campusmate:key-backup:seal:v1");
        let verifier = hmac::sign(&root, b"campusmate:key-backup:verifier:v1");
        let seal = aead::UnboundKey::new(&aead::CHACHA20_POLY1305, seal.as_ref())
            .map_err(|_| anyhow::anyhow!("key backup sealing key is invalid"))?;
        Ok(Self {
            seal: aead::LessSafeKey::new(seal),
            verifier: hmac::Key::new(hmac::HMAC_SHA256, verifier.as_ref()),
        })
    }

    /// `KEY_BACKUP_SECRET` as hex. Unset keeps the v2 behaviour (no share).
    pub fn from_env() -> anyhow::Result<Option<Self>> {
        match std::env::var("KEY_BACKUP_SECRET") {
            Ok(value) if !value.trim().is_empty() => {
                let bytes = hex::decode(value.trim()).context("KEY_BACKUP_SECRET must be hex")?;
                Self::new(&bytes).map(Some)
            }
            _ => Ok(None),
        }
    }

    /// The app's PIN proof keyed to this account, hashed with Argon2id after.
    pub fn verifier_input(&self, uid: &str, proof: &str) -> String {
        let mut context = hmac::Context::with_key(&self.verifier);
        context.update(uid.as_bytes());
        context.update(&[0]);
        context.update(proof.as_bytes());
        hex::encode(context.sign().as_ref())
    }

    /// nonce || ChaCha20-Poly1305(share), bound to the account.
    pub fn seal(&self, uid: &str, share: &[u8; SHARE_LEN]) -> Result<Vec<u8>, ApiError> {
        let mut nonce = [0_u8; NONCE_LEN];
        SystemRandom::new()
            .fill(&mut nonce)
            .map_err(|_| ApiError::unavailable("Secure random generator unavailable"))?;
        let mut body = share.to_vec();
        self.seal
            .seal_in_place_append_tag(
                aead::Nonce::assume_unique_for_key(nonce),
                aad(uid),
                &mut body,
            )
            .map_err(|_| ApiError::internal())?;
        Ok([nonce.as_slice(), &body].concat())
    }

    /// `None` for a share sealed for another account, tampered or truncated.
    pub fn open(&self, uid: &str, sealed: &[u8]) -> Option<[u8; SHARE_LEN]> {
        if sealed.len() != SEALED_LEN {
            return None;
        }
        let (nonce, body) = sealed.split_at(NONCE_LEN);
        let nonce = aead::Nonce::try_assume_unique_for_key(nonce).ok()?;
        let mut body = body.to_vec();
        let plain = self.seal.open_in_place(nonce, aad(uid), &mut body).ok()?;
        <[u8; SHARE_LEN]>::try_from(&*plain).ok()
    }
}

fn aad(uid: &str) -> aead::Aad<Vec<u8>> {
    aead::Aad::from(format!("campusmate:key-backup-share:v1:{uid}").into_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shares_open_only_for_their_account_and_secret() {
        let secret = KeyBackupSecret::new(&[7; 32]).unwrap();
        let share = [9_u8; SHARE_LEN];
        let sealed = secret.seal("alice", &share).unwrap();
        assert_eq!(sealed.len(), SEALED_LEN);
        assert_eq!(secret.open("alice", &sealed), Some(share));
        assert_eq!(secret.open("bob", &sealed), None);
        let other = KeyBackupSecret::new(&[8; 32]).unwrap();
        assert_eq!(other.open("alice", &sealed), None);
        let mut tampered = sealed.clone();
        tampered[NONCE_LEN] ^= 1;
        assert_eq!(secret.open("alice", &tampered), None);
        // Fresh nonce each time: the same share never seals the same way.
        assert_ne!(secret.seal("alice", &share).unwrap(), sealed);
    }

    #[test]
    fn the_verifier_input_depends_on_secret_account_and_proof() {
        let secret = KeyBackupSecret::new(&[7; 32]).unwrap();
        let keyed = secret.verifier_input("alice", "proof");
        assert_eq!(keyed.len(), 64);
        assert_ne!(keyed, "proof");
        assert_ne!(keyed, secret.verifier_input("bob", "proof"));
        assert_ne!(keyed, secret.verifier_input("alice", "proof2"));
        assert_ne!(
            keyed,
            KeyBackupSecret::new(&[8; 32])
                .unwrap()
                .verifier_input("alice", "proof")
        );
        assert!(KeyBackupSecret::new(&[7; 16]).is_err());
    }
}
