/* Card style gallery. usage: NODE_PATH=$(npm root -g) node tests/shots-styles.js dist/bisca-cs1.html cs1 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-cs1.html'));
const TAG = process.argv[3] || 'card-styles';
const OUT = path.join(__dirname, '..', 'reviews', TAG);
fs.mkdirSync(OUT, { recursive: true });

const STYLES = ['classico', 'lusitano', 'clube'];

(async () => {
  const browser = await chromium.launch();
  const logs = [];
  const measures = {};
  const hook = function (p, name) {
    p.on('console', function (m) { if (m.type() === 'error') logs.push(name + ' console: ' + m.text()); });
    p.on('pageerror', function (e) { logs.push(name + ' pageerror: ' + e.message); });
  };

  for (const vp of [{ name: 'desktop', w: 1280, h: 800 }, { name: 'mobile', w: 390, h: 844 }]) {
    for (const style of STYLES) {
      const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
      hook(page, vp.name + '-' + style);
      await page.goto('file://' + FILE);
      await page.waitForTimeout(350);
      await page.click('.style-btn[data-style="' + style + '"]');
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(OUT, vp.name + '-menu-' + style + '.png') });
      measures[vp.name + '-menu-' + style] = await page.evaluate(function () {
        const ms = document.querySelector('.menu-screen');
        const fan = document.querySelector('#hero-fan');
        const fanR = fan ? fan.getBoundingClientRect() : null;
        const kick = document.querySelector('.brand-kicker');
        const kickR = kick ? kick.getBoundingClientRect() : null;
        return {
          scrollH: ms.scrollHeight, clientH: ms.clientHeight,
          checked: (document.querySelector('.style-btn[aria-checked="true"]') || {}).dataset ? document.querySelector('.style-btn[aria-checked="true"]').dataset.style : null,
          fanCls: fan && fan.firstElementChild ? fan.firstElementChild.className : null,
          fanBottom: fanR ? Math.round(fanR.bottom) : null,
          kickerTop: kickR ? Math.round(kickR.top) : null
        };
      });

      await page.evaluate(function () { BISCA_TEST.start({ seed: 9, difficulty: 'medio' }); BISCA_TEST.speed(0.12); });
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(OUT, vp.name + '-game-' + style + '.png') });
      measures[vp.name + '-game-' + style] = await page.evaluate(function () {
        const dom = BISCA_TEST.dom();
        const hc = document.querySelector('#player-hand .hand-card .card');
        const vir = document.querySelector('#vira-slot .card');
        const opp = document.querySelector('#opp-hand .card');
        const r = function (e) { if (!e) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
        return { dom: dom, handCard: r(hc), vira: r(vir), oppBack: r(opp),
          handCls: hc ? hc.className : null, viraCls: vir ? vir.className : null, oppCls: opp ? opp.className : null,
          uses: hc ? Array.prototype.map.call(hc.querySelectorAll('use'), function (u) { return u.getAttribute('href'); }).slice(0, 4) : [] };
      });

      await page.evaluate(function () { return BISCA_TEST.play(0); }).catch(function () {});
      await page.waitForTimeout(160);
      await page.screenshot({ path: path.join(OUT, vp.name + '-trick-' + style + '.png') });
      await page.waitForTimeout(1600);
      await page.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'measures.json'), JSON.stringify({ measures, logs }, null, 2));
  console.log('logs', logs.length ? logs : 'none');
  console.log(JSON.stringify(measures, null, 1).slice(0, 2500));
})();
