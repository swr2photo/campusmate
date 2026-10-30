import test from 'node:test';
import assert from 'node:assert/strict';
import { messageContextPolicy as policy } from '../src/utils/messageContextPolicy.mjs';

const now = Date.now();
const text = {id:'message',senderId:'me',text:'สวัสดี',createdAt:now};
test('only recent outgoing text can be edited, including explicit text mediaType', () => {
  assert.equal(policy(text,'me',now).canEdit,true);
  assert.equal(policy({...text,mediaType:'text'},'me',now).canEdit,true);
  assert.equal(policy(text,'other',now).canEdit,false);
  assert.equal(policy({...text,createdAt:now-300001},'me',now).canEdit,false);
  assert.equal(policy({...text,createdAt:now+1},'me',now).canEdit,false);
  assert.equal(policy({...text,createdAt:{toDate:()=>new Date(now)}},'me',now).canEdit,true);
  assert.equal(policy({...text,createdAt:Math.floor(now/1000)},'me',now).canEdit,true);
  assert.equal(policy({...text,createdAt:{seconds:Math.floor(now/1000)}},'me',now).canEdit,true);
  assert.equal(policy({...text,createdAt:{toDate(){throw Error('invalid timestamp');}}},'me',now).canEdit,false);
});
test('all protected modes exclude media bytes from preview and export actions for both parties', () => {
  for(const mode of ['once','replay'])for(const current of ['me','other'])for(const type of ['image','video']) {
    const p=policy({...text,mediaType:type,mediaUrl:'https://private.invalid/image.enc',viewMode:type==='image'?mode:undefined,videoMode:type==='video'?mode:undefined},current,now);
    assert.equal(p.previewMediaUrl,null);
    assert.equal(p.canForward,false);
    assert.equal(p.canExportImage,false);
    assert.equal(p.canShare,false);
  }
});
test('regular images and GIFs preview the normal file and expose applicable actions', () => {
  for(const type of ['image','gif']) {
    const p=policy({...text,text:type==='gif'?'[GIF]':'[รูปภาพ]',mediaType:type,mediaUrl:'image.enc'},'me',now);
    assert.equal(p.previewMediaUrl,'image.enc');
    assert.equal(p.canExportImage,true);
    assert.equal(p.hasText,false);
    assert.equal(p.canEdit,false);
  }
  assert.equal(policy({...text,mediaType:'image',mediaUrls:['first.enc','second.enc']},'me',now).previewMediaUrl,'first.enc');
});
test('pending, deleted, audio and video messages cannot become editable image messages', () => {
  assert.equal(policy({...text,pendingSync:true},'me',now).canEdit,false);
  assert.equal(policy({...text,isUploading:true,mediaType:'image',mediaUrl:'file://a'},'me',now).canExportImage,false);
  assert.equal(policy({...text,unsent:true,mediaType:'image',mediaUrl:'a.enc'},'me',now).previewMediaUrl,null);
  assert.equal(policy({...text,audioUrl:'a.enc',mediaUrl:'a.enc'},'me',now).hasImage,false);
  assert.equal(policy({...text,mediaType:'video'},'me',now).canForward,false);
  assert.equal(policy(null,'me',now).available,false);
});
