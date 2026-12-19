import { z } from 'zod';
import { envConfig } from '@/config/envConfig';
import { ApiClientError } from '@/exception/ApiClientError';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export class ApiHttpClient {
  private static authTokenProvider: (() => Promise<string | null>) | null = null;

  public static setAuthTokenProvider(provider: () => Promise<string | null>): void {
    this.authTokenProvider = provider;
  }

  public static isBackendConfigured(): boolean {
    return envConfig.apiBaseUrl.length > 0;
  }

  public static async request<T>(
    url: string,
    schema: z.ZodType<T, z.ZodTypeDef, unknown>,
    options: RequestOptions = {},
  ): Promise<T> {
    const correlationId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Correlation-Id': correlationId,
      ...(options.headers ?? {}),
    };

    if (this.authTokenProvider) {
      const token = await this.authTokenProvider();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        if (token.startsWith('local.')) {
          const parts = token.split('.');
          if (parts[1]) {
            headers['X-User-Id'] = parts[1];
          }
        }
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? envConfig.httpTimeoutMs,
    );

    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const rawText = await response.text();
      const parsedBody = rawText.length > 0 ? JSON.parse(rawText) : null;

      if (!response.ok) {
        const errMessage =
          parsedBody?.error?.message ??
          parsedBody?.message ??
          `HTTP ${response.status} requesting ${url}`;
        const errCode =
          parsedBody?.error?.code ?? parsedBody?.errorCode ?? 'HTTP_ERROR';
        throw new ApiClientError(errMessage, response.status, errCode, correlationId);
      }

      const payload =
        parsedBody &&
        typeof parsedBody === 'object' &&
        'success' in parsedBody &&
        'data' in parsedBody
          ? parsedBody.data
          : parsedBody;

      return schema.parse(payload);
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw err;
      }
      if (err instanceof z.ZodError) {
        throw new ApiClientError(
          `Response validation failed: ${err.issues.map((i) => i.message).join(', ')}`,
          500,
          'SCHEMA_VALIDATION_ERROR',
          correlationId,
        );
      }
      throw new ApiClientError(
        err instanceof Error ? err.message : 'Network request failed',
        0,
        'NETWORK_ERROR',
        correlationId,
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
