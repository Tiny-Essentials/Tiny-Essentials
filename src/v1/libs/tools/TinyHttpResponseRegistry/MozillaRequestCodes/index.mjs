/*!
 * MozillaRequestCodes
 * CC-BY-SA 2.5 Licensed
 */

/**
 * A collection of standard HTTP status codes and their corresponding names and descriptions.
 *
 * Credits: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status
 * @license CC-BY-SA-2.5 - https://creativecommons.org/licenses/by-sa/2.5/deed.en
 * @type {import('../JsDoc.mjs').HttpResponses}
 * @since — v1.29.0
 */
const RequestCodes = Object.freeze({
  100: Object.freeze({
    name: 'Continue',
    summary: 'The client should continue the request.',
    description:
      'This interim response indicates that the client should continue the request or ignore the response if the request is already finished.',
  }),
  101: Object.freeze({
    name: 'Switching Protocols',
    summary: 'The server is switching to a different protocol.',
    description:
      "This code is sent in response to an 'Upgrade' request header from the client and indicates the protocol the server is switching to.",
  }),
  102: Object.freeze({
    name: 'Processing',
    summary: 'The request has been received, but no status is available yet.',
    description:
      'This code was used in WebDAV contexts to indicate that a request has been received by the server, but no status was available at the time of the response.',
  }),
  103: Object.freeze({
    name: 'Early Hints',
    summary: 'Allows the user agent to start preloading resources.',
    description:
      "This status code is primarily intended to be used with the 'Link' header, letting the user agent start preloading resources while the server prepares a response or preconnect to an origin from which the page will need resources.",
  }),
  200: Object.freeze({
    name: 'OK',
    summary: 'The request succeeded.',
    description:
      "The request succeeded. The result and meaning of 'success' depends on the HTTP method: GET (resource fetched), HEAD (headers only), PUT or POST (resource description transmitted), or TRACE (request as received).",
  }),
  201: Object.freeze({
    name: 'Created',
    summary: 'The request succeeded, and a new resource was created.',
    description:
      'The request succeeded, and a new resource was created as a result. This is typically the response sent after POST requests, or some PUT requests.',
  }),
  202: Object.freeze({
    name: 'Accepted',
    summary: 'The request has been received but not yet acted upon.',
    description:
      'The request has been received but not yet acted upon. It is noncommittal, since there is no way in HTTP to later send an asynchronous response indicating the outcome of the request. It is intended for cases where another process or server handles the request, or for batch processing.',
  }),
  203: Object.freeze({
    name: 'Non-Authoritative Information',
    summary: 'The metadata is collected from a local or third-party copy.',
    description:
      'This response code means that the returned metadata is not exactly the same as is available from the origin server, but is collected from a local or a third-party copy. This is mostly used for mirrors or backups of another resource.',
  }),
  204: Object.freeze({
    name: 'No Content',
    summary: 'There is no content to send for this request.',
    description:
      'There is no content to send for this request, but the headers are useful. The user agent may update its cached headers for this resource with the new ones.',
  }),
  205: Object.freeze({
    name: 'Reset Content',
    summary: 'Tells the user agent to reset the document.',
    description: 'Tells the user agent to reset the document which sent this request.',
  }),
  206: Object.freeze({
    name: 'Partial Content',
    summary: 'Used in response to a range request.',
    description:
      'This response code is used in response to a range request when the client has requested a part or parts of a resource.',
  }),
  207: Object.freeze({
    name: 'Multi-Status',
    summary: 'Conveys information about multiple resources.',
    description:
      'Conveys information about multiple resources, for situations where multiple status codes might be appropriate. (WebDAV)',
  }),
  208: Object.freeze({
    name: 'Already Reported',
    summary: 'Avoids repeatedly enumerating internal members of multiple bindings.',
    description:
      'Used inside a propstat response element to avoid repeatedly enumerating the internal members of multiple bindings to the same collection. (WebDAV)',
  }),
  226: Object.freeze({
    name: 'IM Used',
    summary: 'The response is a representation of the result of instance-manipulations.',
    description:
      'The server has fulfilled a GET request for the resource, and the response is a representation of the result of one or more instance-manipulations applied to the current instance. (HTTP Delta encoding)',
  }),
  300: Object.freeze({
    name: 'Multiple Choices',
    summary: 'The request has more than one possible response.',
    description:
      'In agent-driven content negotiation, the request has more than one possible response and the user agent or user should choose one of them. There is no standardized way for clients to automatically choose one of the responses, so this is rarely used.',
  }),
  301: Object.freeze({
    name: 'Moved Permanently',
    summary: 'The URL of the requested resource has been changed permanently.',
    description:
      'The URL of the requested resource has been changed permanently. The new URL is given in the response.',
  }),
  302: Object.freeze({
    name: 'Found',
    summary: 'The URI of the requested resource has been changed temporarily.',
    description:
      'This response code means that the URI of requested resource has been changed temporarily. Further changes in the URI might be made in the future, so the same URI should be used by the client in future requests.',
  }),
  303: Object.freeze({
    name: 'See Other',
    summary: 'Directs the client to get the resource at another URI with a GET request.',
    description:
      'The server sent this response to direct the client to get the requested resource at another URI with a GET request.',
  }),
  304: Object.freeze({
    name: 'Not Modified',
    summary: 'The response has not been modified; use the cached version.',
    description:
      'This is used for caching purposes. It tells the client that the response has not been modified, so the client can continue to use the same cached version of the response.',
  }),
  305: Object.freeze({
    name: 'Use Proxy',
    summary: 'The response must be accessed by a proxy.',
    description:
      'Defined in a previous version of the HTTP specification to indicate that a requested response must be accessed by a proxy. It has been deprecated due to security concerns regarding in-band configuration of a proxy.',
  }),
  306: Object.freeze({
    name: 'Unused',
    summary: 'This response code is no longer used.',
    description:
      'This response code is no longer used; but is reserved. It was used in a previous version of the HTTP/1.1 specification.',
  }),
  307: Object.freeze({
    name: 'Temporary Redirect',
    summary: 'Directs the client to another URI with the same method.',
    description:
      "The server sends this response to direct the client to get the requested resource at another URI with the same method that was used in the prior request. This has the same semantics as the '302 Found' response code, with the exception that the user agent must not change the HTTP method used.",
  }),
  308: Object.freeze({
    name: 'Permanent Redirect',
    summary: 'The resource is now permanently located at another URI.',
    description:
      "This means that the resource is now permanently located at another URI, specified by the 'Location' response header. This has the same semantics as the '301 Moved Permanently' HTTP response code, with the exception that the user agent must not change the HTTP method used.",
  }),
  400: Object.freeze({
    name: 'Bad Request',
    summary: 'The request is perceived to be a client error.',
    description:
      'The server cannot or will not process the request due to something that is perceived to be a client error (e.g., malformed request syntax, invalid request message framing, or deceptive request routing).',
  }),
  401: Object.freeze({
    name: 'Unauthorized',
    summary: 'The client must authenticate itself to get the response.',
    description:
      "Although the HTTP standard specifies 'unauthorized', semantically this response means 'unauthenticated'. That is, the client must authenticate itself to get the requested response.",
  }),
  402: Object.freeze({
    name: 'Payment Required',
    summary: 'The initial purpose was for digital payment systems.',
    description:
      'The initial purpose of this code was for digital payment systems, however this status code is rarely used and no standard convention exists.',
  }),
  403: Object.freeze({
    name: 'Forbidden',
    summary: 'The client does not have access rights to the content.',
    description:
      "The client does not have access rights to the content; that is, it is unauthorized, so the server is refusing to give the requested resource. Unlike 401 Unauthorized, the client's identity is known to the server.",
  }),
  404: Object.freeze({
    name: 'Not Found',
    summary: 'The server cannot find the requested resource.',
    description:
      'The server cannot find the requested resource. In the browser, this means the URL is not recognized. In an API, this can also mean that the endpoint is valid but the resource itself does not exist. Servers may also send this response instead of 403 Forbidden to hide the existence of a resource from an unauthorized client. This response code is probably the most well known due to its frequent occurrence on the web.',
  }),
  405: Object.freeze({
    name: 'Method Not Allowed',
    summary: 'The request method is known but not supported for this resource.',
    description:
      'The request method is known by the server but is not supported by the target resource. For example, an API may not allow DELETE on a resource, or the TRACE method entirely.',
  }),
  406: Object.freeze({
    name: 'Not Acceptable',
    summary: 'The server cannot find content that conforms to the criteria.',
    description:
      "This response is sent when the web server, after performing server-driven content negotiation, doesn't find any content that conforms to the criteria given by the user agent.",
  }),
  407: Object.freeze({
    name: 'Proxy Authentication Required',
    summary: 'Authentication is needed to be done by a proxy.',
    description:
      'This is similar to 401 Unauthorized but authentication is needed to be done by a proxy.',
  }),
  408: Object.freeze({
    name: 'Request Timeout',
    summary: 'The server timed out waiting for the request.',
    description:
      'This response is sent on an idle connection by some servers, even without any previous request by the client. It means that the server would like to shut down this unused connection. This response is used much more since some browsers use HTTP pre-connection mechanisms to speed up browsing. Some servers may shut down a connection without sending this message.',
  }),
  409: Object.freeze({
    name: 'Conflict',
    summary: 'The request conflicts with the current state of the server.',
    description:
      'This response is sent when a request conflicts with the current state of the server. In WebDAV remote web authoring, 409 responses are errors sent to the client so that a user might be able to resolve a conflict and resubmit the request.',
  }),
  410: Object.freeze({
    name: 'Gone',
    summary: 'The requested content has been permanently deleted.',
    description:
      "This response is sent when the requested content has been permanently deleted from server, with no forwarding address. Clients are expected to remove their caches and links to the resource. The HTTP specification intends this status code to be used for 'limited-time, promotional services'. APIs should not feel compelled to indicate resources that have been deleted with this status code.",
  }),
  411: Object.freeze({
    name: 'Length Required',
    summary: 'The request lacks the Content-Length header field.',
    description:
      'Server rejected the request because the Content-Length header field is not defined and the server requires it.',
  }),
  412: Object.freeze({
    name: 'Precondition Failed',
    summary: "The client's preconditions were not met.",
    description:
      'In conditional requests, the client has indicated preconditions in its headers which the server does not meet.',
  }),
  413: Object.freeze({
    name: 'Content Too Large',
    summary: 'The request body is larger than the server limits.',
    description:
      'The request body is larger than limits defined by server. The server might close the connection or return a Retry-After header field.',
  }),
  414: Object.freeze({
    name: 'URI Too Long',
    summary: 'The URI is longer than the server is willing to interpret.',
    description:
      'The URI requested by the client is longer than the server is willing to interpret.',
  }),
  415: Object.freeze({
    name: 'Unsupported Media Type',
    summary: 'The media format is not supported by the server.',
    description:
      'The media format of the requested data is not supported by the server, so the server is rejecting the request.',
  }),
  416: Object.freeze({
    name: 'Range Not Satisfiable',
    summary: 'The specified ranges cannot be fulfilled.',
    description:
      "The ranges specified by the Range header field in the request cannot be fulfilled. It's possible that the range is outside the size of the target resource's data.",
  }),
  417: Object.freeze({
    name: 'Expectation Failed',
    summary: 'The expectation indicated by the Expect header cannot be met.',
    description:
      'This response code means that the expectation indicated by the Expect request header field cannot be met by the server.',
  }),
  418: Object.freeze({
    name: "I'm a teapot",
    summary: 'The server refuses to brew coffee with a teapot.',
    description: 'The server refuses the attempt to brew coffee with a teapot.',
  }),
  421: Object.freeze({
    name: 'Misdirected Request',
    summary: 'The request was directed at an unable server.',
    description:
      'The request was directed at a server that is not able to produce a response. This can be sent by a server that is not configured to produce responses for the combination of scheme and authority that are included in the request URI.',
  }),
  422: Object.freeze({
    name: 'Unprocessable Content',
    summary: 'The request was well-formed but contained semantic errors.',
    description:
      'The request was well-formed but was unable to be followed due to semantic errors. (WebDAV)',
  }),
  423: Object.freeze({
    name: 'Locked',
    summary: 'The resource being accessed is locked.',
    description: 'The resource that is being accessed is locked. (WebDAV)',
  }),
  424: Object.freeze({
    name: 'Failed Dependency',
    summary: 'The request failed due to a failure of a previous request.',
    description: 'The request failed due to failure of a previous request. (WebDAV)',
  }),
  425: Object.freeze({
    name: 'Too Early',
    summary: 'The server is unwilling to risk processing a replayable request.',
    description:
      'Indicates that the server is unwilling to risk processing a request that might be replayed.',
  }),
  426: Object.freeze({
    name: 'Upgrade Required',
    summary: 'The server requires the client to upgrade the protocol.',
    description:
      'The server refuses to perform the request using the current protocol but might be willing to do so after the client upgrades to a different protocol. The server sends an Upgrade header in a 426 response to indicate the required protocol(s).',
  }),
  428: Object.freeze({
    name: 'Precondition Required',
    summary: 'The origin server requires the request to be conditional.',
    description:
      "The origin server requires the request to be conditional. This response is intended to prevent the 'lost update' problem, where a client GETs a resource's state, modifies it and PUTs it back to the server, when meanwhile a third party has modified the state on the server, leading to a conflict.",
  }),
  429: Object.freeze({
    name: 'Too Many Requests',
    summary: 'The user has sent too many requests in a given time.',
    description: 'The user has sent too many requests in a given amount of time (rate limiting).',
  }),
  431: Object.freeze({
    name: 'Request Header Fields Too Large',
    summary: 'The request header fields are too large.',
    description:
      'The server is unwilling to process the request because its header fields are too large. The request may be resubmitted after reducing the size of the request header fields.',
  }),
  451: Object.freeze({
    name: 'Unavailable For Legal Reasons',
    summary: 'The resource cannot legally be provided.',
    description:
      'The user agent requested a resource that cannot legally be provided, such as a web page censored by a government.',
  }),
  500: Object.freeze({
    name: 'Internal Server Error',
    summary: 'The server encountered an unexpected condition.',
    description:
      'The server has encountered a situation it does not know how to handle. This error is generic, indicating that the server cannot find a more appropriate 5XX status code to respond with.',
  }),
  501: Object.freeze({
    name: 'Not Implemented',
    summary: 'The request method is not supported by the server.',
    description:
      'The request method is not supported by the server and cannot be handled. The only methods that servers are required to support (and therefore must not return this code) are GET and HEAD.',
  }),
  502: Object.freeze({
    name: 'Bad Gateway',
    summary: 'The server received an invalid response from a gateway.',
    description:
      'This error response means that the server, while working as a gateway to get a response needed to handle the request, got an invalid response.',
  }),
  503: Object.freeze({
    name: 'Service Unavailable',
    summary: 'The server is currently unable to handle the request.',
    description:
      'The server is not ready to handle the request. Common causes are a server that is down for maintenance or that is overloaded. Note that together with this response, a user-friendly page explaining the problem should be sent. This response should be used for temporary conditions and the Retry-After HTTP header should, if possible, contain the estimated time before the recovery of the service. The webmaster must also take care about the caching-related headers that are sent along with this response, as these temporary condition responses should usually not be cached.',
  }),
  504: Object.freeze({
    name: 'Gateway Timeout',
    summary: 'The server acted as a gateway and timed out.',
    description:
      'This error response is given when the server is acting as a gateway and cannot get a response in time.',
  }),
  505: Object.freeze({
    name: 'HTTP Version Not Supported',
    summary: 'The HTTP version used is not supported.',
    description: 'The HTTP version used in the request is not supported by the server.',
  }),
  506: Object.freeze({
    name: 'Variant Also Negotiates',
    summary: 'The server has an internal configuration error.',
    description:
      'The server has an internal configuration error: during content negotiation, the chosen variant is configured to engage in content negotiation itself, which results in circular references when creating responses.',
  }),
  507: Object.freeze({
    name: 'Insufficient Storage',
    summary: 'The server is unable to store the representation.',
    description:
      'The method could not be performed on the resource because the server is unable to store the representation needed to successfully complete the request. (WebDAV)',
  }),
  508: Object.freeze({
    name: 'Loop Detected',
    summary: 'The server detected an infinite loop.',
    description: 'The server detected an infinite loop while processing the request. (WebDAV)',
  }),
  510: Object.freeze({
    name: 'Not Extended',
    summary: "The client's HTTP extension is not supported.",
    description:
      'The client request declares an HTTP Extension (RFC 2774) that should be used to process the request, but the extension is not supported.',
  }),
  511: Object.freeze({
    name: 'Network Authentication Required',
    summary: 'The client needs to authenticate to gain network access.',
    description: 'Indicates that the client needs to authenticate to gain network access.',
  }),
});

/**
 * @typedef {Object} AboutPageInfo
 * @property {string} title - The title of the about page.
 * @property {string} description - The detailed description and licensing information for the about page.
 */

/**
 * Information displayed on the about page, including title and licensing description.
 * @type {AboutPageInfo}
 * @since — v1.29.0
 */
const AboutPageInfo = Object.freeze({
  title: 'HTTP Reference Content',
  description:
    'The HTTP status code definitions and error messages displayed throughout this site are derived from [MDN Web Docs](https://mozilla.org). This reference data is used as an independent dataset and is licensed under the [Creative Commons Attribution-ShareAlike 2.5 Generic (CC-BY-SA-2.5)](https://creativecommons.org) license. Copyright © 1998-2026 by individual mozilla.org contributors.',
});

export { RequestCodes, AboutPageInfo };
