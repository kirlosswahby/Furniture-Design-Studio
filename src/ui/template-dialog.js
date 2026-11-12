/** Reuses the existing parametric controls as an isolated editor panel, without duplicating their rules. */
export function createTemplateDialog({
  element: $,
  captureSession,
  restoreSession,
  openDocument,
  snapshot,
  getError,
}) {
  let catalogCard = null,
    catalogHidden = false;
  let session = null,
    apply = null,
    homes = [];
  function close() {
    if (catalogCard) {
      catalogCard.hidden = catalogHidden;
      catalogCard = null;
    }
    for (const [node, home] of homes) home.replaceWith(node);
    homes = [];
    $('workspaceTemplateDialog').close();
    if (session) restoreSession(session);
    session = null;
  }
  const dialog = $('workspaceTemplateDialog');
  $('workspaceTemplateCancel').onclick = close;
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  $('workspaceTemplateApply').onclick = () => {
    if (getError()) return alert(getError());
    const d = snapshot(),
      done = apply;
    close();
    done(d);
  };
  return {
    open(d, commit) {
      if (!d) return;
      session = captureSession();
      apply = commit;
      try {
        openDocument(d);
        for (const node of [$('editor').querySelector('.leftcol'), $('manufacturingSection')]) {
          const home = document.createComment('template-control-home');
          node.replaceWith(home);
          homes.push([node, home]);
          $('workspaceTemplateFields').append(node);
        }
        catalogCard = $('category').closest('.card');
        catalogHidden = catalogCard.hidden;
        catalogCard.hidden = true;
        dialog.showModal();
      } catch (e) {
        close();
        alert(e.message);
      }
    },
  };
}
