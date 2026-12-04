/**
 * Safe DOM element creation utilities.
 * Uses textContent for strings to prevent XSS without relying on innerHTML.
 */

export function h(tag, attrs = null, ...children) {
  const el = document.createElement(tag);
  let pendingValue = undefined;

  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === undefined || val === null || val === false) continue;
      if (key === 'className') {
        el.className = String(val);
      } else if (key === 'value' && (tag === 'select' || tag === 'input' || tag === 'textarea')) {
        pendingValue = String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dKey, dVal] of Object.entries(val)) {
          if (dVal !== undefined && dVal !== null) {
            el.dataset[dKey] = String(dVal);
          }
        }
      } else if (key === 'style' && typeof val === 'object') {
        Object.assign(el.style, val);
      } else if (key.startsWith('on') && typeof val === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'ref' && typeof val === 'function') {
        val(el);
      } else if (key === 'htmlFor') {
        el.setAttribute('for', String(val));
      } else if (val === true) {
        el.setAttribute(key, '');
      } else {
        el.setAttribute(key, String(val));
      }
    }
  }

  appendChildren(el, children);

  if (pendingValue !== undefined) {
    el.value = pendingValue;
  }

  return el;
}

export function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

export function clearAndMount(container, ...nodes) {
  container.replaceChildren();
  appendChildren(container, nodes);
}
