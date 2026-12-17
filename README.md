# Aether Browser

El navegador de BookOS para Fedora/Linux. Es el Firefox del sistema con la interfaz, las políticas y las preferencias de privacidad de BookOS encima. No se compila Firefox: se monta un árbol de enlaces simbólicos a `/usr/lib64/firefox` junto con la configuración y la piel propias.

El lanzador, el archivo `.desktop`, el icono (`bookos-browser.svg`), el paquete RPM y las rutas de instalación y perfil conservan `bookos-browser` (según la convención `bookos-<app>` para que el pack de iconos no pise a otras aplicaciones), mientras que el ejecutable montado y el `app_id` de Wayland (`--name`, `--class`, `StartupWMClass` y `MOZ_APP_REMOTINGNAME`) son `aether-browser`.

| Qué | Dónde |
|---|---|
| Políticas (DuckDuckGo por defecto, sin Google, Bing, Amazon, eBay ni Perplexity; sin telemetría ni cuentas de Firefox; ETP estricto, HTTPS-only y uBlock Origin) | [`distribution/policies.json`](distribution/policies.json) |
| Prefs de privacidad, rendimiento (WebGPU en Linux, descarga de pestañas con poca memoria, sin precarga de pestaña nueva y un único proceso de reserva) e interfaz (sin IA remota conservando la traducción local, sin Nova, portal FileChooser de BookOS, gesto atrás/adelante con dos dedos y barras de desplazamiento propias), más el montaje de la piel y los actores | [`bookos.cfg`](bookos.cfg) (cargado por [`defaults/pref/autoconfig.js`](defaults/pref/autoconfig.js)) |
| La piel y los iconos propios | [`bookos/bookos.css`](bookos/bookos.css), [`bookos/iconos/`](bookos/iconos/) |
| Disposición (menú principal arriba a la izquierda, recargar/detener dentro de la barra, compartir con soporte de Book Share si `bookos-settings` está instalado, modo enfoque con `F11`), página de inicio personalizable (barra centrada, reloj y saludo, favoritos y fondo de paleta/escritorio/imagen), vista de pestañas en cuadrícula (`Ctrl+Shift+L`), barra de progreso continua, aviso de zoom flotante y paleta dinámica (`~/.config/bookos/palette.css`, aplicada también a `about:preferences`, `about:addons`, paneles laterales y scrollbars web) | [`bookos/bookos.uc.js`](bookos/bookos.uc.js) |
| Actores del repliegue gradual de la barra al hacer scroll | [`bookos/BookosScrollChild.sys.mjs`](bookos/BookosScrollChild.sys.mjs), [`bookos/BookosScrollParent.sys.mjs`](bookos/BookosScrollParent.sys.mjs) |
| Actores del gesto de arrastrar desde el borde superior para recargar | [`bookos/BookosRecargaChild.sys.mjs`](bookos/BookosRecargaChild.sys.mjs), [`bookos/BookosRecargaParent.sys.mjs`](bookos/BookosRecargaParent.sys.mjs) |
| Marca en inglés dentro de `browser/omni.ja`, fuente de traducción superpuesta para paquetes de idioma (`resource://aether/{locale}/`) y etiquetas en español del menú contextual abreviado de pestañas | [`marca/`](marca/), [`construir.sh`](construir.sh), [`bookos/bookos.uc.js`](bookos/bookos.uc.js), [`bookos/l10n/es/bookos-tab-context.ftl`](bookos/l10n/es/bookos-tab-context.ftl) |
| Lanzador con perfil separado, enlace del paquete de idioma del sistema, purga de caché de scripts al cambiar `bookos-version` y remontaje automático tras actualizar Firefox | [`bookos-browser`](bookos-browser) |
| Flujo de desarrollo local y construcción del paquete `.rpm` | [`dev.sh`](dev.sh), [`empaquetar.sh`](empaquetar.sh) |

## Obtener el código

```sh
git clone https://github.com/bookos-os/bookos-browser.git
cd bookos-browser
```

## Requisitos

**Obligatorios** (para montar y ejecutar sobre el sistema):

- `firefox` instalado en `/usr/lib64/firefox`
- `ImageMagick` (comando `magick`, usado por [`construir.sh`](construir.sh) para generar los iconos en `browser/omni.ja`)
- `zip` y `unzip` (para reempaquetar `browser/omni.ja`)
- `bash`

Comprobación rápida:

```sh
command -v firefox magick zip unzip
```

**Opcionales**:

- `firefox-langpacks` (`sudo dnf install firefox-langpacks`): muestra la interfaz en el idioma del sistema; sin ellos arranca en inglés.
- `rpm-build` (`rpmbuild`): solo necesario para generar el paquete `.rpm` con [`empaquetar.sh`](empaquetar.sh).
- Node.js (con `node:test`): solo necesario para ejecutar las pruebas unitarias en `tests/` (sin dependencias externas).

## Instalación

```sh
sudo ./instalar.sh          # para todo el sistema (/usr/local)
./instalar.sh --usuario     # solo para tu usuario, sin sudo (~/.local)
```

Deja instalado el lanzador `bookos-browser`, el icono [`data/bookos-browser.svg`](data/bookos-browser.svg), [`data/bookos-browser.desktop`](data/bookos-browser.desktop) («Aether Browser» en el launchpad y el dock) y el árbol montado en `/usr/local/lib/bookos-browser` (o `~/.local/opt/bookos-browser` con `--usuario`).

> [!NOTE]
> El montaje copia el ejecutable de Firefox para que case exactamente con `libxul.so`. No hace falta reinstalar a mano tras cada actualización de Firefox:
> - El lanzador [`bookos-browser`](bookos-browser) detecta si `/usr/lib64/firefox/firefox` cambió y remonta automáticamente usando la ruta de fuentes guardada en `origen` (en el mismo directorio si tiene permiso de escritura, o como respaldo temporal en `${XDG_CACHE_HOME:-$HOME/.cache}/bookos-browser/montaje`, que limpia cuando el montaje principal vuelve a estar al día).
> - Al instalar mediante `.rpm`, el `%triggerin -- firefox` rehace el montaje automáticamente en cada `dnf upgrade`.
> - Si instalas `firefox-langpacks` por primera vez después de montar, vuelve a ejecutar `instalar.sh` (o `construir.sh`) para preparar las carpetas de marca de cada idioma.

## Desarrollo y pruebas locales

Para desarrollar en local con recarga rápida:

```sh
./dev.sh
```

Monta el navegador en `~/.local/lib/bookos-browser` con [`bookos/`](bookos/) enlazado simbólicamente: los cambios en [`bookos/bookos.css`](bookos/bookos.css) y [`bookos/bookos.uc.js`](bookos/bookos.uc.js) se ven al abrir una ventana nueva (`Ctrl+N`) sin reconstruir (`bookos.cfg` y `distribution/policies.json` sí requieren relanzar `./dev.sh`). Usa un perfil propio (`~/.local/share/bookos-browser/perfil-dev`), purga la caché de scripts (`-purgecaches`) y activa la Caja de herramientas del navegador (`Ctrl+Alt+Shift+I`) para inspeccionar la interfaz.

Si solo quieres probar una compilación local limpia sin instalar en el sistema:

```sh
./construir.sh                      # monta en ~/.local/lib/bookos-browser
BOOKOS_BROWSER_DIR=~/.local/lib/bookos-browser ./bookos-browser
```

Variables de entorno útiles de [`bookos-browser`](bookos-browser) y [`bookos/captura.uc.js`](bookos/captura.uc.js):

- `BOOKOS_BROWSER_DIR`: ruta a un montaje alternativo.
- `BOOKOS_PERFIL`: ruta a un directorio de perfil distinto al predeterminado.
- `BOOKOS_CAPTURA`: ruta donde guardar una captura PNG de la ventana tras la espera (Spectacle no captura bajo el compositor de BookOS).
- `BOOKOS_DEPURAR`: expresión JavaScript evaluada en la ventana y volcada por `stdout`.
- `BOOKOS_CAPTURA_ESPERA`: milisegundos de espera antes de capturar (por defecto `3000`).
- `BOOKOS_CAPTURA_PAUSA`: pausa adicional en milisegundos tras `BOOKOS_DEPURAR` antes de tomar la foto (por defecto `0`).
- `BOOKOS_CAPTURA_SALIR`: si tiene valor, cierra el navegador tras guardar la captura.

## Gestos e interacciones

- **Barra retráctil al hacer scroll**: al desplazarse hacia abajo la barra de direcciones se repliega de forma gradual y vuelve al subir (con una zona muerta de 10 px para ignorar micro-rebotes, ajuste magnético tras pausa y cortacircuitos ante oscilaciones rápidas). Con la barra oculta, pulsar la pestaña activa o llevar el puntero al borde superior la revela, y cambiar el zoom muestra una cápsula flotante con el porcentaje y los controles.
- **Arrastrar para recargar**: al estar al principio de una web, arrastrar hacia abajo con el touchpad o la pantalla táctil muestra «Suelta para recargar». Soltar confirma la recarga (en touchpad también confirma al mover el puntero con un dedo una vez armado); retroceder o pulsar `Escape` cancela. El indicador usa la paleta de BookOS y respeta `prefers-reduced-motion`.

## Pruebas y empaquetado

Las pruebas unitarias de los actores de scroll y recarga se ejecutan con Node.js sin dependencias adicionales:

```sh
node --test --test-isolation=none tests/*.test.mjs
```

Después de actualizar Firefox en Fedora, comprueba la interfaz con esa versión
antes de distribuir Aether Browser:

```sh
bash tests/interfaz.sh
```

La prueba monta Aether en un directorio temporal, comprueba que la barra de
direcciones responde al clic y que Descargas conserva sus controles. Usa un
perfil desechable y páginas internas, sin abrir ventanas.

Para construir el paquete `.rpm` (`noarch`) en `build/rpm/RPMS/`:

```sh
./empaquetar.sh          # versión por fecha (YYYY.MM.DD)
./empaquetar.sh 1.0.0    # versión explícita
```

El paquete instala las fuentes en `/usr/share/bookos-browser` y define un `%triggerin -- firefox` que monta el árbol en `/usr/lib64/bookos-browser` al instalar o actualizar Firefox.

## Contribuir y licencia

Los errores y propuestas se registran en [las incidencias del repositorio](https://github.com/bookos-os/bookos-browser/issues). Antes de abrir un pull request, verifica tus cambios en local con `./dev.sh` y comprueba que pasan las pruebas (`node --test --test-isolation=none tests/*.test.mjs`).

Distribuido bajo licencia **MPL-2.0**.
