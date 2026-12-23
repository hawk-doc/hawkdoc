/**
 * Moves a node that is a block in the editor out of the inline or block
 * elements around it, splitting each of them in two and dropping halves the
 * split leaves empty. It stops at the element matching `boundary`, or the body.
 */
export function liftBlock(node: Element, boundary?: string): void {
  const { body } = node.ownerDocument;
  let parent = node.parentElement;
  while (parent && parent !== body && !(boundary && parent.matches(boundary))) {
    // Everything after the node moves into a copy of its parent
    const tail = parent.cloneNode(false) as Element;
    while (node.nextSibling) tail.appendChild(node.nextSibling);
    if (parent instanceof HTMLOListElement) {
      // The rest of a numbered list carries on counting
      tail.setAttribute('start', String(parent.start + parent.children.length - 1));
    }
    parent.after(node, tail);
    if (isEmpty(tail)) tail.remove();
    if (isEmpty(parent)) parent.remove();
    parent = node.parentElement;
  }
}

function isEmpty(element: Element): boolean {
  return element.textContent === '' && element.querySelector('img, br, hr') === null;
}
