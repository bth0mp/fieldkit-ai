<p align="center">
  <img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png" width="96" alt="">
</p>

<h1 align="center">Fieldkit AI</h1>

<p align="center">
  An AI assistant and field kit for Android that keeps working with no signal.
</p>

<p align="center">
  <a href="https://github.com/bth0mp/fieldkit-ai/releases/latest"><img src="https://img.shields.io/github/v/release/bth0mp/fieldkit-ai?label=download&color=4b3fe0" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Android-7.0%2B%20%C2%B7%20arm64-3ddc84?logo=android&logoColor=white" alt="Android 7.0 or newer, arm64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/price-free-lightgrey" alt="Free">
</p>

<p align="center">
  <img src="docs/images/hero.png" alt="Five screens: an answer from a field manual that names its page, the Home screen, the guide library, the first aid timers and the quick reference cards">
</p>

The language model runs on your phone, so it answers on a trail, at sea or after a storm
takes the network down. Give it free public-domain field manuals or your own PDFs, and it
answers from them and names the guide and page. The first aid timers, signal cards and
calculators need no model at all.

Fieldkit AI is free: no account, no ads, no purchases.

## What it does

**An assistant on your phone**

- Runs GGUF models with llama.cpp, and LiteRT models on the phone's NPU or GPU: Gemma 4,
  Qwen3.5 and thousands more from Hugging Face.
- Every model card says whether it will run on your phone and why, from the memory it
  needs and the memory your phone allows.
- Talk instead of typing, with Whisper speech-to-text on the phone. Ask about photos with
  a vision model, or make images with Stable Diffusion.
- Or use a bigger model on your own computer: connect to Ollama, LM Studio or any
  OpenAI-compatible server on your network.

**Answers from your guides**

- A library of 167 free public-domain guides from US government agencies: first aid and
  medicine, water, food, shelter, power, navigation, radio, repairs, disasters and
  farming. Read them offline, or teach them to the assistant.
- Add your own PDFs and text files to a project. They are indexed on the phone.
- Add Kiwix `.zim` files, such as an offline Wikipedia, and the assistant searches them
  too.
- Under an answer from your guides, a line names the guides and pages it used. Tap one to
  open that page.

**A field kit that needs no model**

- First aid: a CPR beat at 110 a minute, and clocks that show how long each tourniquet
  has been on.
- Quick reference: distress and ground-to-air signals, the radio alphabet, Morse code,
  the Beaufort wind scale and United States radio channels.
- Calculators: units, grid references (latitude/longitude, UTM, MGRS), sunrise, sunset
  and moon times, distance and bearing, and dates. Switch them on and the assistant uses
  them in its answers.
- Checklists, with starter lists from Ready.gov.

**Yours**

- Light, dark, a red Night theme that keeps your night vision, and a high-contrast
  Sunlight theme for reading outdoors.
- Chats, guides and models stay on the phone, behind an optional app lock.
- Field mode saves battery: models load with a shorter memory and image generation is
  off. Home offers it when the battery runs low.

<p align="center">
  <img src="docs/images/kit.png" alt="The Kit tab, a grid reference worked out in Calculators, and the Ready.gov emergency kit checklist">
</p>

## Install

1. On your phone, open the [latest release](https://github.com/bth0mp/fieldkit-ai/releases/latest)
   and download the `.apk` file (about 195 MB).
2. Open it. When Android asks, allow your browser or file manager to install apps.
3. Open Fieldkit AI and download a model. The first screen suggests one for your phone.

To get updates, add this repository to [Obtainium](https://github.com/ImranR98/Obtainium):

<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/bth0mp/fieldkit-ai"><img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" alt="Get it on Obtainium" height="54"></a>

An update installs over the old version and keeps your chats, models, guides and
settings. Each release also has a `.sha256` file to check the download:

```bash
sha256sum -c fieldkit-v0.7.1-eb6a623.apk.sha256
```

Fieldkit AI needs Android 7.0 or newer on a 64-bit ARM phone. How large a model it can
run depends on the phone's memory.

## When it goes online

The model runs on the phone and needs no connection. The app goes online only:

- to download models (from Hugging Face) and guides (from the agency that published
  them),
- to reach a server you add,
- when the assistant uses its web search (Brave Search) or reads a web page. These two
  tools are on until you turn them off under Tools in any chat.

There is no account, analytics or tracking.

## Suggested models

In the app, open Models, search for the repository, and download the `Q4_K_M` file.

| Model | Repository | Notes |
| --- | --- | --- |
| Gemma 4 E2B | `unsloth/gemma-4-E2B-it-GGUF` | Fastest and smallest. Good default. |
| Gemma 4 E4B | `unsloth/gemma-4-E4B-it-GGUF` | Better answers, still quick on a flagship phone. |
| Qwen3.5 9B | `unsloth/Qwen3.5-9B-GGUF` | Best answers of the three; slowest and needs the most memory. |

## Build it yourself

See [docs/BUILDING.md](docs/BUILDING.md) for building, signing and releasing.

## Credits and licenses

The code is MIT licensed; see [LICENSE](LICENSE). The app includes MIT-licensed code from
an earlier open-source project. Its copyright notice is kept in `LICENSE` and in the
app's Open-source licenses screen.

Some bundled parts carry their own terms:

- Image generation uses the prebuilt engine from
  [local-dream](https://github.com/xororz/local-dream) by xororz, included unmodified
  under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Because of it,
  Fieldkit AI must stay free and non-commercial while that engine ships.
- Snapdragon NPU acceleration uses Qualcomm AI Engine Direct (QNN) runtime libraries,
  redistributed under Qualcomm's license terms.

The guides in the library are public-domain works of the United States government. The
app lists every bundled component and its license under About > Open-source licenses.

Fieldkit AI is a reference and timing aid. It does not replace training, a doctor or the
emergency services.
