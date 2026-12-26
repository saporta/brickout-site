// Start-up of the shop page, once the COMING SOON liquid is gone. The title is
// there from the start; then the info text types itself, the glasses flicker
// in, and the photo reel powers on like a TV, each beginning before the last
// one is done. data-boot on .shop-product lists what has begun
// ("text glasses reel"); shop.css does the looks of the last two.
const TEXT = [150, 1350]; // ms: start, duration of the typing
const GLASSES_AT = 850; // ms: flicker length is product-flicker in shop.css
const REEL_AT = 1650; // ms: tv-on / tv-flash in shop.css

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const frame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

// Types the text in place. What isn't typed yet is kept, invisible, so the
// lines never move; the original text nodes are restored at the end.
function prepareTyping(info) {
  const walker = document.createTreeWalker(info, NodeFilter.SHOW_TEXT);
  const parts = [];
  let total = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    parts.push({ node, text: node.data, start: total, row: node.parentElement.closest('dl > div') });
    total += node.data.length;
  }
  parts.forEach((part) => {
    part.rest = document.createElement('span');
    part.rest.className = 'untyped';
    part.rest.textContent = part.text;
    part.node.data = '';
    part.node.after(part.rest);
    part.row?.classList.add('is-untyped');
  });

  const show = (count) => {
    parts.forEach((part) => {
      if (part.done) return;
      const n = Math.min(Math.max(count - part.start, 0), part.text.length);
      if (n > 0) part.row?.classList.remove('is-untyped');
      part.node.data = part.text.slice(0, n);
      part.rest.textContent = part.text.slice(n);
      part.rest.classList.toggle('has-caret', n > 0 && n < part.text.length);
      if (n === part.text.length) { part.rest.remove(); part.done = true; }
    });
  };
  return async () => {
    const t0 = performance.now();
    let t = 0;
    while (t < 1) {
      t = Math.min((performance.now() - t0) / TEXT[1], 1);
      show(Math.floor(t * total));
      if (t < 1) await frame();
    }
  };
}

export default async function bootShop(product) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; // everything is simply there
  while (!product.querySelector('.product-info')) await frame();
  product.dataset.boot = 'text';
  const type = prepareTyping(product.querySelector('.product-info'));
  wait(TEXT[0]).then(type);
  wait(GLASSES_AT).then(() => {
    product.dataset.boot += ' glasses';
    window.dispatchEvent(new Event('shop-glasses-on')); // the hologram tint starts strong (GlassesModel)
  });
  wait(REEL_AT).then(() => { product.dataset.boot += ' reel'; });
}
