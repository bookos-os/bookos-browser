#!/usr/bin/bash
set -euo pipefail

raiz=$(dirname "$(dirname "$(realpath "$0")")")
temporal=$(mktemp -d)
trap 'rm -rf "$temporal"' EXIT

"$raiz/construir.sh" "$temporal/montaje"
"$temporal/montaje/aether-browser" --version
mkdir -p "$temporal/cache"

comprobar() {
  local caso=$1 url=$2
  local perfil="$temporal/perfil-$caso" registro="$temporal/$caso.log"
  mkdir "$perfil"
  printf '%s\n' 'user_pref("browser.dom.window.dump.enabled", true);' > "$perfil/user.js"

  if ! XDG_CACHE_HOME="$temporal/cache" MOZ_HEADLESS=1 \
    BOOKOS_BROWSER_DIR="$temporal/montaje" BOOKOS_PERFIL="$perfil" \
    BOOKOS_CAPTURA="$temporal/$caso.png" BOOKOS_CAPTURA_SALIR=1 \
    BOOKOS_CAPTURA_ESPERA=3000 BOOKOS_CAPTURA_PAUSA=0 \
    BOOKOS_DEPURAR="($comprobacion)('$url')" \
    timeout 30s "$raiz/bookos-browser" -no-remote "$url" > "$registro" 2>&1 ||
    ! grep -Fxq "[bookos] Prueba de interfaz superada" "$registro"; then
    printf 'Falló la prueba de interfaz en %s (%s).\n' "$caso" "$url" >&2
    tail -n 25 "$registro" >&2
    return 1
  fi
  printf 'Interfaz comprobada en %s.\n' "$caso"
}

# Una caja recortada por un antepasado conserva sus dimensiones. Probar el
# punto que recibiría el clic detecta el recorte que dejaba vacía la barra.
comprobacion=$(cat <<'JS'
(esperada) => {
  const url = gBrowser.currentURI.spec;
  const inicio = document.documentElement.hasAttribute("bookos-nueva");
  if (url !== esperada || inicio !== (esperada === "about:newtab")) {
    throw Error(`La pestaña no está en el estado esperado (${url}).`);
  }
  const campo = document.getElementById("urlbar-input");
  const { x, y, width, height } = campo.getBoundingClientRect();
  if (!document.elementsFromPoint(x + width / 2, y + height / 2).includes(campo)) {
    throw Error(`El campo de dirección está oculto o recortado (${url}).`);
  }
  if (esperada === "about:downloads") {
    const pagina = gBrowser.selectedBrowser.contentDocument;
    const cabecera = pagina?.getElementById("bookos-cabecera-descargas");
    if (!cabecera?.querySelector("input[type=search]") ||
        !cabecera.querySelector("[command=downloadsCmd_clearDownloads]")) {
      throw Error("Faltan los controles de la página de descargas.");
    }
  }
  return "Prueba de interfaz superada";
}
JS
)

comprobar navegación about:robots
comprobar inicio about:newtab
comprobar descargas about:downloads
