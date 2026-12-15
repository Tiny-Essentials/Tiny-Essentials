# 🌐 Html (deprecated)

> 🏷️ **Since v1.28.1**

### 🌐 `fetchTemplate(...)`

Loads data from a remote URL using the Fetch API, with support for custom HTTP methods, retries, timeouts, headers, and even external abort controllers.

#### 📥 Parameters

- `url` _(string)_: The full URL to fetch from (must start with `http://`, `https://`, `/`, `./`, or `../`).
- `options` _(object)_ _(optional)_:

  - `signal` _(`AbortSignal` | `null`)_: Custom abort signal.
  - `method` _(string)_: The HTTP method to use (e.g., `GET`, `POST`, `PUT`, `DELETE`, etc.).
  - `timeout` _(number)_: Request timeout in milliseconds. Default is `0` (no timeout).
  - `retries` _(number)_: Number of retry attempts if the request fails. Default is `0`.
  - `headers` _(object)_: Additional headers to include in the request.
  - `body` _(object)_: Request body. If the value is a plain object, it will be automatically stringified as JSON.
  - `onProgress` _((loaded: number, total: number) => void)_: Track the load progress.
  - `returnResponse` _((res: Response) => ResponseInit)_ _(optional)_: The callback function to return the ResponseInit to ReadableStream.
