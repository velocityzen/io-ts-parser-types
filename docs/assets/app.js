// fp-ts-docs theme: color theme, navigation, copy buttons, scroll spy and search.
// Plain script (no modules), so the site also works from file://.
(function () {
  "use strict";

  var root = document.body.getAttribute("data-root") || "";
  var html = document.documentElement;
  var THEME_KEY = "fp-ts-docs-theme";

  // --- color theme ---------------------------------------------------------------

  var SUN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  function effectiveTheme() {
    var chosen = html.getAttribute("data-theme");
    if (chosen === "light" || chosen === "dark") return chosen;
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  var themeToggle = document.querySelector(".theme-toggle");
  function paintThemeToggle() {
    if (themeToggle)
      themeToggle.innerHTML = effectiveTheme() === "dark" ? SUN : MOON;
  }
  if (themeToggle) {
    paintThemeToggle();
    themeToggle.addEventListener("click", function () {
      var next = effectiveTheme() === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (e) {
        /* storage may be unavailable */
      }
      paintThemeToggle();
    });
  }

  // --- navigation ---------------------------------------------------------------

  var menuToggle = document.querySelector(".menu-toggle");
  function setNav(open) {
    document.body.classList.toggle("nav-open", open);
    if (menuToggle) menuToggle.setAttribute("aria-expanded", String(open));
  }
  if (menuToggle) {
    menuToggle.addEventListener("click", function () {
      setNav(!document.body.classList.contains("nav-open"));
    });
    document.addEventListener("click", function (event) {
      if (!document.body.classList.contains("nav-open")) return;
      var target = event.target;
      if (
        target.closest &&
        !target.closest(".sidebar") &&
        !target.closest(".menu-toggle")
      )
        setNav(false);
    });
  }

  var current = document.querySelector('.module-list a[aria-current="page"]');
  if (current && current.scrollIntoView)
    current.scrollIntoView({ block: "center" });

  // --- copy buttons -------------------------------------------------------------

  Array.prototype.forEach.call(
    document.querySelectorAll("pre.code"),
    function (pre) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "copy-button";
      button.textContent = "Copy";
      button.addEventListener("click", function () {
        var code = pre.querySelector("code");
        var text = (code || pre).innerText;
        var done = function () {
          button.textContent = "Copied";
          button.classList.add("copied");
          setTimeout(function () {
            button.textContent = "Copy";
            button.classList.remove("copied");
          }, 1500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText)
          navigator.clipboard.writeText(text).then(done);
      });
      pre.appendChild(button);
    },
  );

  // --- scroll spy ---------------------------------------------------------------

  var tocLinks = {};
  Array.prototype.forEach.call(
    document.querySelectorAll(".toc-nav a"),
    function (a) {
      tocLinks[decodeURIComponent(a.getAttribute("href").slice(1))] = a;
    },
  );
  var spied = document.querySelectorAll(
    ".content .category > .decl, .content .category",
  );
  if ("IntersectionObserver" in window && spied.length > 0) {
    var visible = {};
    var activate = function () {
      var best = null;
      Array.prototype.forEach.call(spied, function (el) {
        if (
          visible[el.id] &&
          tocLinks[el.id] &&
          (!best ||
            el.getBoundingClientRect().top < best.getBoundingClientRect().top)
        ) {
          if (el.classList.contains("decl") || !best) best = el;
        }
      });
      Object.keys(tocLinks).forEach(function (id) {
        tocLinks[id].classList.toggle(
          "active",
          best !== null && best.id === id,
        );
      });
    };
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          visible[entry.target.id] = entry.isIntersecting;
        });
        activate();
      },
      { rootMargin: "-64px 0px -55% 0px" },
    );
    Array.prototype.forEach.call(spied, function (el) {
      observer.observe(el);
    });
  }

  // --- search -------------------------------------------------------------------

  var search = document.querySelector(".search");
  var input = document.querySelector(".search-input");
  var list = document.querySelector(".search-results");
  var trigger = document.querySelector(".search-trigger");
  if (!search || !input || !list) return;

  var entries = window.FP_TS_DOCS_SEARCH || [];
  var selected = 0;
  var results = [];

  function escape(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[ch];
    });
  }

  function score(entry, query) {
    var name = entry.n.toLowerCase();
    var last = name.slice(name.lastIndexOf(".") + 1);
    var s = 0;
    if (name === query || last === query) s = 100;
    else if (name.indexOf(query) === 0 || last.indexOf(query) === 0)
      s = 80 - Math.min(20, name.length - query.length);
    else if (name.indexOf(query) >= 0)
      s = 50 - Math.min(20, name.indexOf(query));
    else if (entry.m.toLowerCase().indexOf(query) >= 0) s = 20;
    else if (entry.d.toLowerCase().indexOf(query) >= 0) s = 10;
    else return 0;
    if (entry.k === "module") s += 5;
    if (entry.x) s -= 5;
    return s;
  }

  function mark(name, query) {
    var at = name.toLowerCase().indexOf(query);
    if (at < 0 || query === "") return escape(name);
    return (
      escape(name.slice(0, at)) +
      "<mark>" +
      escape(name.slice(at, at + query.length)) +
      "</mark>" +
      escape(name.slice(at + query.length))
    );
  }

  function render() {
    var query = input.value.trim().toLowerCase();
    if (query === "") {
      results = [];
      list.innerHTML =
        '<li class="search-empty">Type to search modules and declarations</li>';
      return;
    }
    results = entries
      .map(function (entry) {
        return { entry: entry, score: score(entry, query) };
      })
      .filter(function (r) {
        return r.score > 0;
      })
      .sort(function (a, b) {
        return (
          b.score - a.score ||
          a.entry.n.length - b.entry.n.length ||
          (a.entry.n < b.entry.n ? -1 : 1)
        );
      })
      .slice(0, 50);
    selected = 0;
    if (results.length === 0) {
      list.innerHTML =
        '<li class="search-empty">No results for “' +
        escape(input.value.trim()) +
        "”</li>";
      return;
    }
    list.innerHTML = results
      .map(function (r, i) {
        var e = r.entry;
        return (
          '<li role="option" aria-selected="' +
          (i === selected) +
          '"' +
          (e.x ? ' class="search-result-deprecated"' : "") +
          ">" +
          '<a href="' +
          escape(root + e.u) +
          '">' +
          '<span class="search-result-name">' +
          mark(e.n, query) +
          ' <span class="kind kind-' +
          escape(e.k.replace(/ /g, "-")) +
          '">' +
          escape(e.k) +
          "</span></span>" +
          '<span class="search-result-module">' +
          (e.k === "module" ? "" : escape(e.m)) +
          "</span>" +
          (e.d
            ? '<span class="search-result-description">' +
              escape(e.d) +
              "</span>"
            : "") +
          "</a></li>"
        );
      })
      .join("");
  }

  function select(index) {
    var items = list.querySelectorAll("li[role=option]");
    if (items.length === 0) return;
    selected = (index + items.length) % items.length;
    Array.prototype.forEach.call(items, function (item, i) {
      item.setAttribute("aria-selected", String(i === selected));
    });
    items[selected].scrollIntoView({ block: "nearest" });
  }

  function open() {
    search.hidden = false;
    input.select();
    input.focus();
    render();
  }

  function close() {
    search.hidden = true;
  }

  if (trigger) trigger.addEventListener("click", open);
  search.querySelector(".search-backdrop").addEventListener("click", close);
  input.addEventListener("input", render);
  list.addEventListener("click", close);
  input.addEventListener("keydown", function (event) {
    if (event.key === "ArrowDown") {
      select(selected + 1);
      event.preventDefault();
    } else if (event.key === "ArrowUp") {
      select(selected - 1);
      event.preventDefault();
    } else if (event.key === "Enter") {
      var link = list.querySelectorAll("li[role=option] a")[selected];
      if (link) {
        close();
        window.location.href = link.href;
      }
    }
  });

  document.addEventListener("keydown", function (event) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(
      document.activeElement && document.activeElement.tagName,
    );
    if (event.key === "Escape" && !search.hidden) {
      close();
    } else if (
      (event.key === "/" && !typing) ||
      (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey))
    ) {
      event.preventDefault();
      open();
    }
  });
})();
