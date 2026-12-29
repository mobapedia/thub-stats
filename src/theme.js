document.title = "Thub Stats"

// runs before the page is drawn so it doesn't flash the wrong theme
{
    const system = matchMedia("(prefers-color-scheme: light)")
    window.setTheme = value => {
        try {
            if (value !== undefined) value === "system" ? localStorage.removeItem("thub-theme") : localStorage.setItem("thub-theme", value)
            value = localStorage.getItem("thub-theme")
        } catch {}
        document.documentElement.dataset.theme = ["light", "dark"].includes(value) ? value : system.matches ? "light" : "dark"
        window.readColors?.()
        document.dispatchEvent(new CustomEvent("theme"))
    }
    system.addEventListener("change", () => setTheme())
    setTheme()
}
