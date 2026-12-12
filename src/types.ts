export type NodePropertyTypes =
  | 'string'
  | 'number'
  | 'boolean'
  | 'options'
  | 'multiOptions'
  | 'json'
  | 'collection';

export interface INodePropertyOptions {
  name: string;
  value: string | number | boolean;
  description?: string;
  action?: string;
}

export interface IDisplayOptions {
  show?: Record<string, Array<string | number | boolean>>;
  hide?: Record<string, Array<string | number | boolean>>;
}

export interface INodeProperties {
  displayName: string;
  name: string;
  type: NodePropertyTypes;
  default: unknown;
  required?: boolean;
  description?: string;
  placeholder?: string;
  noDataExpression?: boolean;
  options?: INodePropertyOptions[];
  typeOptions?: {
    password?: boolean;
    minValue?: number;
    maxValue?: number;
    rows?: number;
  };
  displayOptions?: IDisplayOptions;
}

export interface ICredentialTestRequest {
  request: {
    baseURL?: string;
    url: string;
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    headers?: Record<string, string>;
  };
}

export interface IAuthenticateGeneric {
  type: 'generic';
  properties: {
    headers?: Record<string, string>;
    qs?: Record<string, string>;
  };
}

export interface ICredentialType {
  name: string;
  displayName: string;
  documentationUrl?: string;
  properties: INodeProperties[];
  authenticate?: IAuthenticateGeneric;
  test?: ICredentialTestRequest;
}

export interface INodeCredentialDescription {
  name: string;
  required?: boolean;
}

export interface INodeTypeDescription {
  displayName: string;
  name: string;
  icon?: string;
  group: string[];
  version: number;
  subtitle?: string;
  description: string;
  defaults: {
    name: string;
  };
  inputs: string[];
  outputs: string[];
  credentials?: INodeCredentialDescription[];
  properties: INodeProperties[];
}

export type IDataObject = Record<string, unknown>;

export interface INodeExecutionData {
  json: IDataObject;
  pairedItem?: { item: number } | Array<{ item: number }>;
}

export interface IHttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  json?: boolean;
  returnFullResponse?: boolean;
  ignoreHttpStatusErrors?: boolean;
  timeout?: number;
}

export interface IExecuteFunctions {
  getInputData(): INodeExecutionData[];
  getNodeParameter(parameterName: string, itemIndex: number, fallbackValue?: unknown): unknown;
  getCredentials<T = IDataObject>(type: string): Promise<T>;
  continueOnFail(): boolean;
  getNode(): { name: string; type: string };
  helpers?: {
    httpRequest?: (options: IHttpRequestOptions) => Promise<unknown>;
    httpRequestWithAuthentication?: (
      credentialType: string,
      options: IHttpRequestOptions
    ) => Promise<unknown>;
    returnJsonArray?: (items: IDataObject[]) => INodeExecutionData[];
  };
}

export interface INodeType {
  description: INodeTypeDescription;
  execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]>;
}
