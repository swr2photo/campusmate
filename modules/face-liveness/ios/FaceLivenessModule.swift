import AWSPluginsCore
import AVFoundation
import ExpoModulesCore
import FaceLiveness
import SwiftUI

// Bridge to the AWS-maintained SwiftUI liveness detector. The JS side gets
// only "the stream finished" or a safe error code: never images or scores.
// The server decides the verification result.
//
// Runs after the gesture phase. Written against amplify-ui-swift-liveness
// 1.5.0; the EAS iOS build is its first compile, and device QA is pending.
//
// The challenge (movement + light, or movement only for photosensitive
// people) is chosen by the server's CreateFaceLivenessSession preferences;
// the detector's default options use the front camera for both. Confirm the
// pinned Amplify UI version supports FaceMovementChallenge before release.

private struct LivenessCredentials: AWSTemporaryCredentials {
  let accessKeyId: String
  let secretAccessKey: String
  let sessionToken: String
  let expiration: Date
}

/// Serves the short-lived STS credentials issued by the Rust backend for this
/// one session. They live in memory only and are never written or logged.
private struct SessionCredentialsProvider: AWSCredentialsProvider {
  let credentials: LivenessCredentials
  func fetchAWSCredentials() async throws -> AWSCredentials { credentials }
}

struct PresentOptions: Record {
  @Field var sessionId: String = ""
  @Field var region: String = ""
  @Field var credentials: [String: String] = [:]
}

private struct LivenessScreen: View {
  let sessionId: String
  let region: String
  let provider: SessionCredentialsProvider
  let onFinish: (Result<Void, FaceLivenessDetectionError>) -> Void
  @State private var isPresented = true

  var body: some View {
    FaceLivenessDetectorView(
      sessionID: sessionId,
      credentialsProvider: provider,
      region: region,
      isPresented: $isPresented,
      onCompletion: onFinish
    )
  }
}

private func safeCode(_ error: FaceLivenessDetectionError) -> String {
  switch error {
  case .userCancelled: return "CANCELLED"
  case .cameraPermissionDenied: return "CAMERA_UNAVAILABLE"
  case .sessionTimedOut, .sessionNotFound: return "SESSION_EXPIRED"
  default: return "SERVICE_UNAVAILABLE"
  }
}

public class FaceLivenessModule: Module {
  private var presenting = false // Accessed only on the main queue.
  private var activeSessionId: String?
  private var activeHost: UIViewController?
  private var activeCancel: (() -> Void)?
  private var cancelledSessions: [String] = []

  public func definition() -> ModuleDefinition {
    Name("FaceLiveness")

    Function("cancel") { (sessionId: String) in
      DispatchQueue.main.async {
        if self.activeSessionId == sessionId, let cancelActive = self.activeCancel {
          cancelActive()
          return
        }
        if !self.cancelledSessions.contains(sessionId) {
          self.cancelledSessions.append(sessionId)
          while self.cancelledSessions.count > 4 {
            self.cancelledSessions.removeFirst()
          }
        }
      }
    }

    AsyncFunction("present") { (options: PresentOptions, promise: Promise) in
      let formatter = ISO8601DateFormatter()
      formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      let fallback = ISO8601DateFormatter()
      guard
        !options.sessionId.isEmpty, options.sessionId.count <= 128,
        options.region == "ap-southeast-7",
        let accessKeyId = options.credentials["accessKeyId"],
        let secretAccessKey = options.credentials["secretAccessKey"],
        let sessionToken = options.credentials["sessionToken"],
        let rawExpiration = options.credentials["expiration"],
        let expiration = formatter.date(from: rawExpiration) ?? fallback.date(from: rawExpiration),
        expiration > Date(), !accessKeyId.isEmpty, !secretAccessKey.isEmpty, !sessionToken.isEmpty
      else {
        promise.reject("SERVICE_UNAVAILABLE", "Invalid liveness session")
        return
      }
      let provider = SessionCredentialsProvider(credentials: LivenessCredentials(
        accessKeyId: accessKeyId,
        secretAccessKey: secretAccessKey,
        sessionToken: sessionToken,
        expiration: expiration
      ))

      DispatchQueue.main.async {
        if let idx = self.cancelledSessions.firstIndex(of: options.sessionId) {
          self.cancelledSessions.remove(at: idx)
          promise.reject("CANCELLED", "Liveness check cancelled")
          return
        }
        guard !self.presenting else {
          promise.reject("SERVICE_UNAVAILABLE", "A liveness check is already open")
          return
        }
        guard let presenter = self.appContext?.utilities?.currentViewController() else {
          promise.reject("SERVICE_UNAVAILABLE", "No screen to present on")
          return
        }
        self.presenting = true
        self.activeSessionId = options.sessionId
        var finished = false
        var host: UIViewController?

        let finishWith: (_ resolve: Bool, _ errorCode: String?, _ errorMessage: String?) -> Void = { resolve, errorCode, errorMessage in
          guard !finished else { return }
          finished = true
          let controller = host
          self.activeSessionId = nil
          self.activeHost = nil
          self.activeCancel = nil
          host = nil // Break the hosting-controller/completion closure cycle.
          let complete = {
            self.presenting = false
            if resolve {
              promise.resolve(["streamCompleted": true])
            } else {
              promise.reject(errorCode ?? "SERVICE_UNAVAILABLE", errorMessage ?? "Liveness check ended")
            }
          }
          if let controller, controller.presentingViewController != nil {
            controller.dismiss(animated: true, completion: complete)
          } else {
            complete()
          }
        }

        self.activeCancel = {
          finishWith(false, "CANCELLED", "Liveness check cancelled")
        }

        let presentCamera = {
          if let idx = self.cancelledSessions.firstIndex(of: options.sessionId) {
            self.cancelledSessions.remove(at: idx)
            finishWith(false, "CANCELLED", "Liveness check cancelled")
            return
          }
          guard !finished else { return }
          let screen = LivenessScreen(
            sessionId: options.sessionId,
            region: options.region,
            provider: provider,
            onFinish: { result in
              DispatchQueue.main.async {
                switch result {
                case .success:
                  finishWith(true, nil, nil)
                case .failure(let error):
                  finishWith(false, safeCode(error), "Liveness check ended")
                }
              }
            }
          )
          let controller = UIHostingController(rootView: screen)
          controller.modalPresentationStyle = .fullScreen
          host = controller
          self.activeHost = controller
          presenter.present(controller, animated: true)
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
          presentCamera()
        case .notDetermined:
          AVCaptureDevice.requestAccess(for: .video) { granted in
            DispatchQueue.main.async {
              if granted { presentCamera() }
              else { finishWith(false, "CAMERA_UNAVAILABLE", "Camera permission denied") }
            }
          }
        default:
          finishWith(false, "CAMERA_UNAVAILABLE", "Camera permission denied")
        }
      }
    }
  }
}
