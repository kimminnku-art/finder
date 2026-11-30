export function shouldDeleteLayer(event, {open,blocked,canDelete}) {
  if (!open || blocked || !canDelete || event.defaultPrevented || event.key !== 'Delete' ||
      event.repeat || event.isComposing || event.keyCode === 229 ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  const target=event.target;
  return !target?.isContentEditable && !target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
}
