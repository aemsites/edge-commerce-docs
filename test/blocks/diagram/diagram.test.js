import { expect } from '@esm-bundle/chai';
import decorate from '../../../blocks/diagram/diagram.js';

const fixtureURL = new URL('./fixtures/diagram.html', import.meta.url);
const visible = (block) => [...block.querySelectorAll('img')].filter((img) => img.getClientRects().length);

describe('Diagram block', () => {
  let main;
  let originalClass;
  before(async function loadStyles() {
    this.timeout(10000);
    await Promise.all(['/styles/styles.css', '/blocks/diagram/diagram.css'].map((href) => new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = resolve;
      link.onerror = () => { throw new Error(`Failed to load ${href}`); };
      document.head.append(link);
    })));
  });
  beforeEach(async function loadFixture() {
    this.timeout(10000);
    originalClass = document.body.className;
    const html = await (await fetch(fixtureURL)).text();
    const holder = document.createElement('div');
    holder.innerHTML = html;
    main = holder.querySelector('main');
    document.body.append(main);
    main.querySelectorAll('img').forEach((img) => {
      img.src = new URL(`./fixtures/${img.getAttribute('src')}`, import.meta.url);
    });
    await Promise.all([...main.querySelectorAll('img')].map((img) => new Promise((resolve, reject) => {
      if (img.complete && img.naturalWidth) resolve();
      else {
        img.onload = resolve;
        img.onerror = reject;
      }
    })));
  });
  afterEach(() => {
    main.remove();
    document.body.className = originalClass;
  });
  it('uses the existing explicit body themes, switches dynamically, and retains one accessible image', () => {
    const block = main.querySelector('.diagram');
    decorate(block);
    for (const theme of ['light', 'dark', 'light']) {
      document.body.className = `${theme}-theme`;
      expect(visible(block)).to.have.length(1);
      expect(visible(block)[0].src).to.include(`${theme}.jpg`);
      expect(visible(block)[0].alt).to.equal('Client sends a request to the service.');
    }
  });
  it('has a single image before JS and follows system preference with no body override', () => {
    document.body.className = '';
    const block = main.querySelector('.diagram');
    const theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    expect(visible(block)).to.have.length(1);
    expect(visible(block)[0].src).to.include(`${theme}.jpg`);
  });
  it('falls back to the remaining variant on load failure and keeps meaningful alt if both fail', () => {
    document.body.className = 'dark-theme';
    const block = main.querySelector('.diagram');
    decorate(block);
    const [light, dark] = block.querySelectorAll('img');
    dark.dispatchEvent(new Event('error'));
    expect(visible(block)).to.deep.equal([light]);
    light.dispatchEvent(new Event('error'));
    expect(visible(block)).to.deep.equal([light]);
    expect(light.alt).not.to.equal('');
  });
  it('preserves authored pictures and sources, and fills the available width proportionally', () => {
    document.body.className = 'light-theme';
    const block = main.querySelector('.diagram');
    const img = block.querySelector('img');
    const picture = img.closest('picture');
    const source = document.createElement('source');
    source.srcset = img.src;
    picture.prepend(source);
    decorate(block);
    expect(block.querySelector('picture')).to.equal(picture);
    expect(picture.querySelector('source')).to.equal(source);
    expect(visible(block)).to.deep.equal([img]);
    expect(img.getBoundingClientRect().width).to.equal(block.getBoundingClientRect().width);
    expect(img.getBoundingClientRect().height / img.getBoundingClientRect().width)
      .to.be.closeTo(img.naturalHeight / img.naturalWidth, 0.01);
  });
  it('shows the dark alternative when the light row has no source', () => {
    document.body.className = 'light-theme';
    const block = main.querySelector('.diagram');
    const [light, dark] = block.querySelectorAll('img');
    light.removeAttribute('src');
    decorate(block);
    expect(visible(block)).to.deep.equal([dark]);
    expect(dark.alt).to.equal('Client sends a request to the service.');
  });
  it('handles missing rows, empty image sources and an empty block', () => {
    document.body.className = 'dark-theme';
    const block = main.querySelector('.diagram');
    block.lastElementChild.remove();
    decorate(block);
    expect(visible(block)).to.have.length(1);
    block.firstElementChild.querySelector('img').removeAttribute('src');
    decorate(block);
    block.replaceChildren();
    expect(() => decorate(block)).not.to.throw();
  });
});
