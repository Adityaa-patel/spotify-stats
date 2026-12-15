(() => {
  const status = document.getElementById("copy-status");

  document.querySelectorAll(".copy").forEach((button) => {
    button.addEventListener("click", async () => {
      const target = document.getElementById(button.dataset.copy);
      if (!target) return;
      const text = target.innerText;
      const original = button.textContent;

      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "Copied";
        if (status) status.textContent = "Copied to clipboard";
      } catch {
        button.textContent = "Failed";
        if (status) status.textContent = "Copy failed";
      }

      window.setTimeout(() => {
        button.textContent = original;
        if (status) status.textContent = "";
      }, 1600);
    });
  });
})();
