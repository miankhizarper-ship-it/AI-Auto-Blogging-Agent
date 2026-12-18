export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 502 | 503 | 504;

export class AppError extends Error {
  constructor(
    public readonly status: ErrorStatus,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Safe storage error; driver errors may contain credentials and are not exposed. */
export class StorageError extends Error {
  constructor(message = 'MongoDB could not complete the operation. Check the storage configuration and try again.') {
    super(message);
    this.name = 'StorageError';
  }
}

export class PublishError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublishError';
  }
}
