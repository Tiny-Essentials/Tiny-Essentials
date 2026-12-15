# 🎵 Media Content Module

> 🏷️ **Since v1.27.0**

Welcome to the documentation for the media content module! This module is the heart of the media processing pipeline, responsible for downloading audio, extracting rich metadata (ID3 tags), managing memory for image blobs, and preparing finalized `MediaContent` objects for the radio system. 🚀

---

## 📑 Table of Contents

- [📦 Data Structures & Types](#-data-structures--types)
  - [🎼 Core Metadata Types](#-core-metadata-types)
  - [🖼️ Image & Picture Types](#️-image--picture-types)
  - [🚦 Progress & Error Types](#-progress--error-types)
- [❌ Custom Errors](#-custom-errors)
  - [`MediaLoadingError`](#medialoadingerror)
- [🛠️ Utility Functions](#️-utility-functions)
  - [Factory & Validation](#factory--validation)
  - [Data & Memory Management](#data--memory-management)
- [🚀 Main Operations](#-main-operations)
  - [`extractMediaId3Tags`](#extractmediaid3tags)
  - [`parseMediaMetadata`](#parsemediametadata)

---

## 📦 Data Structures & Types

These definitions ensure type safety and provide a clear blueprint for how media information is structured throughout the application.

### 🎼 Core Metadata Types

| Type                   | Description                                                                                                                                                                                                                                                |
| :--------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MediaContent`         | **The Final Object.** A combination of `MediaContentBase` and `MediaContentMetadata`. This is what the system uses for playback.                                                                                                                           |
| `MediaContentBase`     | The essential properties: `id`, `title`, `artist`, `duration`, `url`, `weight`, and an optional `mediaType` (e.g., 'audio', 'video') to facilitate content filtering when using both `HtmlAudioAdapter` and `HtmlVideoAdapter` within a `TinyMediaPlayer`. |
| `MediaContentMetadata` | Rich metadata modeled after `music-metadata`. Includes `album`, `genre`, `year`, `track` info, etc.                                                                                                                                                        |
| `MediaNumber`          | A structure for indexing: `{ no: number \| null, of: number \| null }`.                                                                                                                                                                                    |
| `UnknownArtistGetter`  | A type that can be a `string` or a function returning a `string`.                                                                                                                                                                                          |

### 🖼️ Image & Picture Types

| Type                  | Description                                                                             |
| :-------------------- | :-------------------------------------------------------------------------------------- |
| `IPicture`            | Represents an image attachment (like album art).                                        |
| `IPictureTemplate<T>` | A generic template for pictures, where `T` is the data type (`Uint8Array` or `string`). |

### 🚦 Progress & Error Types

| Type                   | Description                                                                                     |
| :--------------------- | :---------------------------------------------------------------------------------------------- |
| `LoadingMediaProgress` | Tracks the current state: `status` ('loading' or 'success'), `stage`, and the `url`.            |
| `LoadingProgressStage` | Stages: `INITIALIZING` ➡️ `DOWNLOADING` ➡️ `METADATA_LOADED` ➡️ `EXTRACTING_ID3` ➡️ `COMPLETE`. |
| `LoadingErrorStage`    | Error stages: `INITIALIZING`, `DOWNLOADING`, `METADATA`, `ID3`, or `UNKNOWN`.                   |

---

## ❌ Custom Errors

### `MediaLoadingError`

Used to provide specific context when something goes wrong during the media preparation lifecycle.

- **Properties:**
  - `message`: Human-readable error description.
  - `url`: The URL that caused the failure.
  - `stage`: The `LoadingErrorStage` where the error occurred.

---

## 🛠️ Utility Functions

### Factory & Validation

| Function                  | Description                                                          |
| :------------------------ | :------------------------------------------------------------------- |
| `getMediaContentBase`     | Returns a fresh, empty `MediaContentBase` object.                    |
| `valMediaContentMetadata` | Performs strict validation on a full `MediaContentMetadata` object.  |
| `valFetchMediaContent`    | Performs strict validation on a full `MediaContentFetchData` object. |

### Data & Memory Management

| Function             | Description                                                                                                                             |
| :------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `generateSimpleHash` | Generates a deterministic 8-character ID from a string using SHA-1.                                                                     |
| `convertToBlobUrl`   | Converts `Uint8Array` or Base64 strings into high-performance Blob URLs. It also tracks usage to prevent memory leaks.                  |
| `blobUrlToBase64`    | Converts a `blob:` URL back into a Base64 Data URL. Useful for exporting data.                                                          |
| `revokeContentUrls`  | Safely cleans up memory by revoking Blob URLs associated with a `MediaContent` object. **Call this when media is no longer needed!** 🧹 |

---

## 🚀 Main Operations

### `extractMediaId3Tags`

Downloads an audio file and uses a provided parser to extract its internal metadata.

- **Parameters:**
  - `url` (string): The full URL of the audio file.
  - `parseFile` (Function): A callback that accepts a `Blob` and returns a promise with metadata.
  - `convertBase64toBlob` (boolean): If true, the image content will be converted directly into a high-performance Blob URL, use this method.
- **Returns:** `Promise<MediaContentMetadata>`
- **Throws:** `TypeError` for invalid arguments or `Error` for network/parsing failures.

---

### `parseMediaMetadata`

**The Primary Factory Method.** This is the main entry point for turning a URL or an Audio element into a fully prepared `MediaContent` object. It handles the heavy lifting: downloading, metadata extraction, fallback logic, and progress reporting.

#### 📝 Parameters

| Parameter             | Type                         | Description                                                                                              |
| :-------------------- | :--------------------------- | :------------------------------------------------------------------------------------------------------- |
| `source`              | `string \| HTMLMediaElement` | The audio source (URL or Audio object).                                                                  |
| `defaultMetadata`     | `Partial<MediaContent>`      | Default data for the metadata.                                                                           |
| `metadata`            | `Partial<MediaContent>`      | Manual overrides for the metadata (highest priority).                                                    |
| `parseFile`           | `ParseMediaContentMetadata`  | The library function used to parse the file.                                                             |
| `callbacks`           | `Object`                     | Contains `onProgress` and `onError` listeners.                                                           |
| `convertBase64toBlob` | `boolean`                    | If true, the image content will be converted directly into a high-performance Blob URL, use this method. |
| `unknownArtist`       | `UnknownArtistGetter`        | Logic to determine the artist if none is found.                                                          |

#### 💡 Usage Examples

**1. Using a simple URL with manual overrides:**

```javascript
import { parseMediaMetadata } from 'tiny-essentials/basics/mediaContent';
import { parseBlob } from 'music-metadata';

// Note: We pass empty objects for default/manual if we want to jump straight to the parser
const track = await parseMediaMetadata(
  '/assets/song.mp3',
  {},
  { title: 'Manual Override' },
  parseBlob,
);

console.log(track.title); // "Manual Override"
```

**2. Using an existing Audio object with progress tracking:**

```javascript
const audio = new Audio('/assets/song.mp3');

const track = await parseMediaMetadata(audio, {}, {}, parseBlob, {
  onProgress: (p) => console.log(`[${p.stage}] ${p.status}`),
  onError: (e) => console.error(`Error at ${e.stage}: ${e.error.message}`),
});
```
