// Menu configuration shared by the native bridge and contract tests.
export function auxiliaryMessageMenu(policy, { imageReady, canEdit, canReport, forwardTargets = [], title = '' } = {}) {
  if (!policy.available) return { menuTitle: '', menuItems: [] };
  const action = (key, text, symbol, destructive = false, disabled = policy.pending) => ({
    actionKey: key, actionTitle: text,
    icon: { type: 'IMAGE_SYSTEM', imageValue: { systemName: symbol } },
    menuAttributes: [...(destructive ? ['destructive'] : []), ...(disabled ? ['disabled'] : [])],
  });
  const items = [action('reply', 'ตอบกลับ', 'arrowshape.turn.up.left')];
  if (policy.canForward) items.push({
    menuTitle: 'ส่งต่อ', icon: { type: 'IMAGE_SYSTEM', imageValue: { systemName: 'paperplane' } },
    menuItems: [action('forward', 'เลือกบทสนทนา...', 'ellipsis.message'),
      ...forwardTargets.map((target, i) => action(`forward:${i}`, target.name || 'แชต', 'person.crop.circle'))],
  });
  if (policy.canExportImage) {
    items.push(action('save-image', 'บันทึกรูปภาพ', 'arrow.down.to.line'));
    items.push(action('copy-image', 'คัดลอกรูปภาพ', 'doc.on.doc', false, !imageReady));
  }
  if (policy.hasText) items.push(action('copy', policy.hasImage ? 'คัดลอกคำบรรยาย' : 'คัดลอกข้อความ', 'doc.on.doc'));
  if (policy.canEdit && canEdit) items.push(action('edit', 'แก้ไข', 'pencil'));
  items.push({ menuTitle: '', menuOptions: ['displayInline'], menuItems: [
    action('delete', 'ลบสำหรับคุณ', 'trash', true),
    ...(policy.mine ? [action('unsend', 'ยกเลิกการส่ง', 'arrow.uturn.backward.circle', true)]
      : canReport ? [action('report', 'รายงานข้อความนี้', 'flag', true)] : []),
  ] });
  return { menuTitle: title, menuItems: items };
}

export function auxiliaryActionAllowed(key, policy, { imageReady, canEdit, canReport, forwardTargets = [] } = {}) {
  if (!policy.available || policy.pending) return false;
  if (['reply', 'delete'].includes(key)) return true;
  if (key === 'unsend') return policy.mine;
  if (key === 'report') return !policy.mine && canReport;
  if (key === 'edit') return policy.canEdit && canEdit;
  if (key === 'copy') return policy.hasText;
  if (key === 'save-image') return policy.canExportImage;
  if (key === 'copy-image') return policy.canExportImage && imageReady;
  if (key === 'forward') return policy.canForward;
  if (/^forward:\d+$/.test(key)) return policy.canForward && Boolean(forwardTargets[Number(key.slice(8))]?.id);
  return false;
}
