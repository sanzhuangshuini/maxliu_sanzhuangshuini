/* 导航词被鼠标轻轻推开，离开后缓动回位。
   所有带侧边栏的页面（首页、gallery、about、contact、blog 列表）共用这一份。
   博客文章页没有引用它。

   推力以词"原本的位置"到鼠标的距离算：太远不动，中间最大，正好落在词上又回到 0，
   所以仍然点得到。位移写在 CSS 的独立属性 translate 上，不碰各页面自己的 transform。 */
(function () {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // 文字链接：首页的 .hot、侧边栏 #navbar（不含 logo 那个带图片的链接）、博客列表的 #sidebar
  const els = [...document.querySelectorAll("#navbar a, #sidebar a, .hot")]
    .filter(a => !a.querySelector("img"));
  if (!els.length) return;

  const R = 170;     // 影响半径（px）
  const MAX = 34;    // 最大位移（px）
  const EDGE = 6;    // 词离可见区域边缘至少留的距离（px），避免被推出屏幕或被侧边栏裁掉
  const words = els.map(el => ({
    el, x: 0, y: 0,
    clip: el.closest("#sidebar")   // 博客列表的侧边栏会裁切溢出，推开范围要限制在它里面
  }));

  let mx = -9999, my = -9999;
  addEventListener("mousemove", e => { mx = e.clientX; my = e.clientY; });
  document.addEventListener("mouseleave", () => { mx = my = -9999; });

  function textRect(el) {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect();
  }

  function tick() {
    words.forEach(w => {
      const r = textRect(w.el);
      const cx = r.left + r.width / 2 - w.x;      // 减去当前位移 = 原本的位置
      const cy = r.top + r.height / 2 - w.y;
      const dx = cx - mx, dy = cy - my;
      const d = Math.hypot(dx, dy);

      let tx = 0, ty = 0;
      if (d < R && d > 0.5) {
        const push = MAX * Math.sin(Math.PI * d / R);
        tx = dx / d * push;
        ty = dy / d * push;
      }

      // 限制在可见范围内（原位 + 位移 不越过边缘）
      const box = w.clip ? w.clip.getBoundingClientRect()
                         : { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
      const left0 = r.left - w.x, right0 = r.right - w.x;
      const top0 = r.top - w.y, bottom0 = r.bottom - w.y;
      tx = Math.min(Math.max(tx, box.left + EDGE - left0), box.right - EDGE - right0);
      ty = Math.min(Math.max(ty, box.top + EDGE - top0), box.bottom - EDGE - bottom0);
      // 词本身比可用范围还宽/高时（上下界反过来），就不动这一轴
      if (box.right - box.left < right0 - left0 + 2 * EDGE) tx = 0;
      if (box.bottom - box.top < bottom0 - top0 + 2 * EDGE) ty = 0;

      w.x += (tx - w.x) * 0.12;
      w.y += (ty - w.y) * 0.12;
      w.el.style.translate = w.x.toFixed(2) + "px " + w.y.toFixed(2) + "px";
    });
    requestAnimationFrame(tick);
  }
  tick();
})();
