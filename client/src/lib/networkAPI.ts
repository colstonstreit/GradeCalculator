export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface NetworkResponse<T = unknown> {
  status: number;
  message: string;
  data: T;
}

export interface NetworkError {
  status: number;
  message: string;
  // Parsed JSON body, raw text, or the thrown fetch error
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  error: any;
}

function fetch_wrapper<T>(url: string, method: HttpMethod = "GET", data: unknown = {}): Promise<NetworkResponse<T>> {
  const options: RequestInit = {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
  };

  // Add body if not GET request (they can't have body, only query params)
  if (method !== "GET") {
    options.body = JSON.stringify(data);
  }

  return new Promise((resolve, reject) => {
    fetch(url, options)
      .then((resp) => {
        if (resp.ok) {
          resp.text().then((text) => {
            try {
              const body = JSON.parse(text);
              return resolve({
                status: resp.status,
                message: resp.statusText,
                data: body,
              });
            } catch {
              return resolve({
                status: resp.status,
                message: resp.statusText,
                data: text as T,
              });
            }
          });
        } else {
          resp.text().then((errorObj) => {
            try {
              const body = JSON.parse(errorObj);
              return reject({
                status: resp.status,
                message: resp.statusText,
                error: body,
              } satisfies NetworkError);
            } catch {
              return reject({
                status: resp.status,
                message: resp.statusText,
                error: errorObj,
              } satisfies NetworkError);
            }
          });
        }
      })
      .catch((error) => {
        reject({
          status: -1,
          message: `Error: ${error.message}`,
          error: error,
        } satisfies NetworkError);
      });
  });
}

const NetworkAPI = {
  _fetch: function <T>(url: string, method: string, data?: unknown): Promise<NetworkResponse<T>> {
    switch (method.trim().toUpperCase()) {
      case "GET":
        return this.get<T>(url, data as Record<string, string | null> | undefined);
      case "POST":
        return this.post<T>(url, data);
      case "PATCH":
        return this.patch<T>(url, data);
      case "PUT":
        return this.put<T>(url, data);
      case "DELETE":
        return this.delete<T>(url, data);
      default:
        throw Error("Unexpected HTTP method");
    }
  },

  get: function <T>(url: string, queryParams: Record<string, string | null> = {}): Promise<NetworkResponse<T>> {
    // Convert null to undefined for GET Requests
    const paramsCopy = { ...queryParams };
    for (const param in paramsCopy) {
      if (paramsCopy[param] === null) delete paramsCopy[param];
    }
    // Add query parameters into URL
    if (Object.keys(paramsCopy).length > 0) {
      url = `${url}?${new URLSearchParams(paramsCopy as Record<string, string>).toString()}`;
    }
    // Do GET Request on finalized URL
    return fetch_wrapper<T>(url, "GET");
  },

  post: function <T>(url: string, data?: unknown): Promise<NetworkResponse<T>> {
    return fetch_wrapper<T>(url, "POST", data);
  },

  patch: function <T>(url: string, data?: unknown): Promise<NetworkResponse<T>> {
    return fetch_wrapper<T>(url, "PATCH", data);
  },

  put: function <T>(url: string, data?: unknown): Promise<NetworkResponse<T>> {
    return fetch_wrapper<T>(url, "PUT", data);
  },

  delete: function <T>(url: string, data?: unknown): Promise<NetworkResponse<T>> {
    return fetch_wrapper<T>(url, "DELETE", data);
  },
};

export default NetworkAPI;
