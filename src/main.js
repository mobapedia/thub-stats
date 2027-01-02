// starts everything: settings first, so a bad data source can always be changed back, then the data, then the tabs
const slug = name => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
// each tab adds what to do with the part of the link after its name
const ROUTES = {}
// what to put in the link for a search. a plain number would open that auction or pitch instead
const searchPath = text => { text = text.trim().replace(/^#(?=\d+$)/, "").replaceAll("/", " "); return text }
// puts what's open in the address bar so it can be shared. replace = don't add a step to the back button
const setPath = (tab, sub, replace) => {
    const now = location.hash, next = "#" + tab + (sub === "" || sub == null ? "" : "/" + String(sub).split("/").map(x => encodeURIComponent(x).replaceAll("%20", "+")).join("/"))
    if (now === next || now && !now.startsWith("#" + tab)) return
    history[replace || !now.includes("/") ? "replaceState" : "pushState"](null, "", next)
}

// hover text
{
    const tip = document.getElementById("tip")
    const show = e => {
        const target = e.target.closest?.("[data-tip]")
        if (!target?.dataset.tip) return tip.style.display = "none"
        tip.textContent = target.dataset.tip
        tip.style.display = "block"
        tip.style.left = Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, e.clientX + 12)) + "px"
        tip.style.top = (e.clientY - tip.offsetHeight - 10 < 4 ? e.clientY + 18 : e.clientY - tip.offsetHeight - 10) + "px"
    }
    document.addEventListener("pointermove", show)
    document.addEventListener("pointerdown", show)
}

// lists with their own scrolling don't catch the wheel until they're clicked, same as the graphs. only with a mouse, touch works as usual
{
    const lists = [...document.querySelectorAll(".sc")].filter(box => box.style.maxHeight)
    const update = box => box.classList.toggle("cut", box.scrollHeight - box.clientHeight - box.scrollTop > 4)
    for (const box of lists) {
        const on = () => box.classList.add("on")
        box.classList.add("held")
        box.addEventListener("pointerdown", on)
        box.addEventListener("focusin", on)
        box.addEventListener("pointerleave", () => box.classList.remove("on"))
        box.addEventListener("scroll", () => update(box))
        box.addEventListener("wheel", e => {
            if (box.classList.contains("on") || !box.classList.contains("cut") || setting("list") || !matchMedia("(hover:hover) and (pointer:fine)").matches) return
            setting("list", "1")
            const hint = document.createElement("div")
            hint.className = "zh"
            hint.style.position = "fixed"
            hint.style.left = e.clientX + "px"
            hint.style.top = e.clientY + 20 + "px"
            hint.style.bottom = "auto"
            hint.textContent = "Click the list to scroll it"
            document.body.append(hint)
            setTimeout(() => hint.remove(), 2500)
        }, {passive: true})
        new ResizeObserver(() => update(box)).observe(box.firstElementChild)
    }
}

const addScript = name => new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = `src/${name}.js`
    script.onload = resolve
    script.onerror = () => reject(new Error(`couldn't load src/${name}.js`))
    document.body.append(script)
})
let DATA
;(async () => {
    await addScript("settings")
    try {
        DATA = await loadAll()
        for (const name of ["trades", "leaderboard", "shops", "pitches", "rates", "auctions"]) await addScript(name)
    } catch (e) {
        console.error(e)
        const box = document.getElementById("load")
        if (box) box.textContent = `Something went wrong: ${e.message}.` + (setting("data") || document.querySelector(".fr .own") ? " Check the data source in the settings at the top right." : " Try reloading the page.")
    }
})()
