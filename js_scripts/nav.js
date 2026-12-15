/* 左侧导航栏：about、contact、gallery 三个页面共用。
   用法：在原来放导航栏的位置写（没有 logo，文字在侧边栏里垂直居中）
       <script src="/js_scripts/nav.js" data-theme="light"></script>   浅色背景（深色字）
       <script src="/js_scripts/nav.js" data-theme="dark"></script>    深色背景（白字）
   这个脚本会在原地插入导航栏的 HTML、注入样式，并给当前页的链接加上 active。
   首页（文字放在人像上）和博客列表（#sidebar）的导航不一样，没有用它。
   改导航词、颜色、位置，只改这一个文件。 */
(function () {
  const script = document.currentScript;
  const dark = script.dataset.theme === "dark";

  // —— 样式（只有文字颜色随主题变）——
  const style = document.createElement("style");
  style.textContent = `
    /* 左侧 Sidebar */
    #navbar {
      position: fixed;
      width: 350px;
      height: 100vh;
      background-color: rgba(243, 243, 243, 0);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      justify-content: safe center;   /* 文字在侧边栏里垂直居中；窗口太矮时从顶部排起，不会被裁掉 */
      gap: 130px;
      padding: 20px;
      box-sizing: border-box;
      z-index: 9999;
    }

    #navbar a {
      font-size: 1em;
      font-weight: bold;
      text-decoration: none;
      transition: color 0.2s ease;
      color: ${dark ? "#ffffff" : "#1f1f1f"};
    }

    #navbar a.active {
      color: #9eba4a !important;
    }

    #navbar a:hover {
      color: #9eba4a;
    }
  `;
  document.head.appendChild(style);

  // —— 导航栏 HTML ——
  script.insertAdjacentHTML("beforebegin", `
  <nav id="navbar">
    <a href="/index.html">HOME</a>
    <a href="/gallery/index.html">GALLERY</a>
    <a href="/about/index.html">ABOUT</a>
    <a href="/blog/index.html" target="_blank" rel="noopener noreferrer">BLOG</a>
    <a href="/contact/index.html">CONTACT</a>
  </nav>`);

  // —— 当前页高亮：链接所在的第一级目录和当前页相同就加 active ——
  function getDir(path) {
    const parts = path.split("/").filter(Boolean);
    if (parts.length <= 1) return "";   // 根目录或 /index.html = HOME
    return parts[0];                    // gallery, blog, about, contact...
  }
  const currentDir = getDir(location.pathname);
  document.querySelectorAll("#navbar a").forEach(a => {
    if (getDir(new URL(a.href, location.origin).pathname) === currentDir) a.classList.add("active");
  });
})();
