# New Year's Eve

This project is a web application that displays a countdown to New Year's Eve with fireworks and background images. The application is built using HTML, CSS, and JavaScript, and it can be deployed as a Docker container using Nginx.

## Features

- Countdown to New Year's Eve
- Fireworks display
- Selectable background scenes, including no background at all
- Configurable countdown position, scale, and rotation

## Getting Started

### Prerequisites

- Docker

### Running Locally

To run the application locally using Docker, follow these steps:

1. Clone the repository:

   ```sh
   git clone https://github.com/Mr-Comand/NewYearsEve.git
   cd NewYearsEve
   ```
2. Build the Docker image:
```sh
docker build -t newyearseve .
```
3. Run the Docker container:
```sh
docker build -t newyearseve .
```
4. Open your browser and navigate to http://localhost:80 to see the application.
```sh
docker run -p 80:80 newyearseve
```
## GitHub Actions
This project uses GitHub Actions to build and push the Docker image to GitHub Container Registry. The workflow is triggered on push to version tags (e.g., `v1.0.0`) and can also be manually triggered.

## Docker Image
The Docker image for this project is available on GitHub Container Registry:

* `ghcr.io/mr-comand/newyearseve:latest`

# Configuration
The application includes a configuration menu that allows you to:

* Choose a background scene, or turn the background off entirely
* Adjust the countdown position
* Scale the countdown
* Rotate the countdown

## Backgrounds
Every background scene lives in its own folder under `assets/images/<id>/`, for example `assets/images/default/`. A scene may have any number of layers, numbered from `0` (background) to the maximum (frontmost). The layer files are listed in a `config.json` inside the scene folder:

```json
{
  "titles": {
    "en": "Old",
    "de": "Alt"
  },
  "layers": [
    { "file": "0.png" },
    { "file": "1.png" },
    { "file": "2.png" }
  ]
}
```

* `titles` maps a language code to the scene name shown in the background menu. The active browser language is used, falling back to the base language and then `en`. Use `title` for a single name shared by all languages. The built-in default scene uses `titleKey` (`backgroundDefault`) from `assets/lang/*.json`, as does the "No Background" option (`backgroundNone`); these are the only background strings kept in the translation files.
* `layers` are drawn in order, from back to front. By default, layer `0` gets `z-index: 0`, middle layers get `z-index: 5` (behind the fireworks), and the last layer gets `z-index: 15` (in front of the fireworks). Add an optional `"z"` to a layer entry to override its `z-index`.

To add a scene, create the folder with its numbered layer images and a `config.json` listing its titles, then add its folder name to `backgroundSceneIds` in [assets/js/config.js](assets/js/config.js). The selected scene is stored in the `background` URL parameter (`default` is omitted, `none` disables the background).


## Custom Domains (Share Links)
Shared links use the `/s/` page to decompress the settings stored in the URL hash. The domains used for sharing are configured in `assets/config/config.json`:

```json
{
  "shortDomain": "f.example.com",
  "mainDomain": "fireworks.example.com",
  "shortDomainUseS": false
}
```

* `mainDomain` is the site users are redirected to after a shared link is decompressed.
* `shortDomain` is the domain placed in shared links (`https://f.example.com/#...` by default).
* `shortDomainUseS` controls whether `/s/` is used on the short domain:
  * `false` (default): shared links are `https://f.example.com/#...`; `/s/` on the short domain is rewritten to the root by the reverse proxy (or redirected to the main domain if accessed directly).
  * `true`: shared links are `https://f.example.com/s/#...` and handled on the short domain.

In Docker, mount your own config file so you can change the domains without rebuilding the image. The included `docker-compose.yml` does this and adds Traefik labels for both `fireworks.example.com` and `f.example.com`, including a `replacepathregex` middleware that maps `/s/` on the short domain to `/`. Remove that middleware (and its two labels) if `shortDomainUseS` is `true`.

### Share Link Payload

Share links are generated and decoded by [assets/js/shareCodec.js](assets/js/shareCodec.js), which is shared by [assets/js/compressUrl.js](assets/js/compressUrl.js) and [assets/js/decompress.js](assets/js/decompress.js). The codec is stateless: the same settings always produce the same payload, and nothing is stored server-side.

* Short parameter names are used (`background` → `bg`, `thanksText` → `tt`, …), and numeric settings are written without trailing zeros (`42.50` → `42.5`).
* The payload is UTF-8 text, raw-DEFLATE compressed only when that makes it shorter.
* The payload starts with a format version byte and is written with a custom base-79 alphabet of URL-fragment-safe characters (`A-Z a-z 0-9 - . _ ~ ! $ ' ( ) * + , ; : @ / ?`, excluding `%`, `#`, `&`, `=`), prefixed with `~`. This packs the payload denser than base64url, so links are shorter, and the characters survive a URL fragment without percent-encoding.
* Older share links still decode: base64url payloads without the `~` prefix (format version 2) and the original zlib-compressed JSON links remain supported.

# License
This project is licensed under the MIT License. See the LICENSE file for details.

Note: The images in `assets/images/` are owned by Mr_Comand and are not covered by the MIT License. If you want to host this project on your own, you may not use the provided images — if you want to use them, please ask for permission by opening a GitHub issue. See `assets/images/LICENSE.md` for details.