// Inherit the page loader's version. Worker imports already append their own query.
const modFileQuery = document.currentScript?.src ? new URL(document.currentScript.src).search : ""

for (file in modInfo.modFiles) {
    let script = document.createElement("script");
    script.setAttribute("src", "js/" + modInfo.modFiles[file] + modFileQuery);
    script.setAttribute("async", "false");
    document.head.insertBefore(script, document.getElementById("temp"));
}

