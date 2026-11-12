declare module 'pg' {
  export class Client {
    constructor(config?: any);
    connect(): Promise<void>;
    query(text: string, values?: any[]): Promise<{ rows: any[] }>;
    end(): Promise<void>;
  }
}
