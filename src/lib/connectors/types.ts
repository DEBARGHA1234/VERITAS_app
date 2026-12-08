export type ConnectorField = {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  placeholder?: string;
};

type ConnectorTestResult = {
  identity: string;
  meta: Record<string, string | boolean | null>;
};

export type ConnectorDef = {
  id: string;
  label: string;
  helpText: string;
  fields: readonly ConnectorField[];
  test: (credentials: Record<string, string>) => Promise<ConnectorTestResult>;
};
