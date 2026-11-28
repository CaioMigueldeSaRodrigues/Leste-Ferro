/* Leste Ferro — interface e envio de orçamento via WhatsApp */
(() => {
  "use strict";

  const button = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".nav-links");

  function closeMenu() {
    if (!button || !nav) return;
    nav.classList.remove("open");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", "Abrir menu");
    document.body.classList.remove("menu-open");
  }

  if (button && nav) {
    button.addEventListener("click", () => {
      const isOpen = button.getAttribute("aria-expanded") === "true";
      if (isOpen) {
        closeMenu();
      } else {
        nav.classList.add("open");
        button.setAttribute("aria-expanded", "true");
        button.setAttribute("aria-label", "Fechar menu");
        document.body.classList.add("menu-open");
      }
    });
    nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu();
    });
    window.matchMedia("(min-width: 941px)").addEventListener("change", closeMenu);
  }

  const year = document.querySelector("#year");
  if (year) year.textContent = String(new Date().getFullYear());

  const serviceSelect = document.querySelector("#servico");
  document.querySelectorAll("[data-product]").forEach((link) => {
    link.addEventListener("click", () => {
      if (serviceSelect) serviceSelect.value = link.dataset.product || "";
    });
  });

  const form = document.querySelector("#quote-form");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const get = (name) => String(new FormData(form).get(name) || "").trim();
      const nome = get("nome");
      const telefone = get("telefone");
      const empresa = get("empresa");
      const email = get("email");
      const servico = get("servico");
      const descricao = get("descricao");

      if (!nome || !telefone || !servico) return;

      const linhas = [
        "Olá, Leste Ferro! Gostaria de solicitar uma cotação.",
        "",
        "*Nome:* " + nome,
        ...(empresa ? ["*Empresa:* " + empresa] : []),
        "*Telefone:* " + telefone,
        ...(email ? ["*E-mail:* " + email] : []),
        "*Serviço:* " + servico,
        ...(descricao ? ["*Descrição:* " + descricao] : []),
        "",
        "Mensagem enviada pelo site institucional da Leste Ferro."
      ];

      const url = "https://wa.me/5592984218948?text=" + encodeURIComponent(linhas.join("\n"));
      const janela = window.open(url, "_blank", "noopener,noreferrer");
      if (!janela) window.location.href = url;
    });
  }

  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.classList.add("js-animate");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -35px 0px", threshold: 0.08 });
    document.querySelectorAll("[data-reveal]").forEach((element) => observer.observe(element));
  }
})();