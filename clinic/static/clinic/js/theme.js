(() => {
    const themeKey = "quiet-hours-theme";
    const root = document.documentElement;
    const savedTheme = localStorage.getItem(themeKey);
    root.dataset.theme = savedTheme === "dark" ? "dark" : "light";

    function updateThemeColor() {
        const themeColor = document.querySelector('meta[name="theme-color"]');
        if (themeColor) {
            themeColor.content = root.dataset.theme === "dark" ? "#101a15" : "#f5f8f7";
        }
    }

    function updateToggle(button) {
        const isDark = root.dataset.theme === "dark";
        button.setAttribute("aria-pressed", String(isDark));
        button.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} mode`);
        button.querySelector("[data-theme-icon]").textContent = isDark ? "☼" : "☾";
        button.querySelector("[data-theme-label]").textContent = isDark ? "Light mode" : "Dark mode";
    }

    function attachToggles() {
        updateThemeColor();
        document.querySelectorAll("[data-theme-toggle]").forEach(button => {
            updateToggle(button);
            button.addEventListener("click", () => {
                root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
                localStorage.setItem(themeKey, root.dataset.theme);
                updateThemeColor();
                document.querySelectorAll("[data-theme-toggle]").forEach(updateToggle);
            });
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", attachToggles, { once: true });
    } else {
        attachToggles();
    }
})();
