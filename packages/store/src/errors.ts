export class WorkIdConflictError extends Error {
  override name = 'WorkIdConflictError';

  constructor(id: string, existingKey: string, incomingKey: string) {
    super(`Work id ${id} belongs to "${existingKey}" and cannot be reused for "${incomingKey}"`);
  }
}
