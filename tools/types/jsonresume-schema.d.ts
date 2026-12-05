// The official JSON Resume package ships no types. These cover the two
// parts the tests use.
declare module "@jsonresume/schema" {
  interface SchemaError {
    property?: string;
    message?: string;
    stack?: string;
  }

  const jsonResume: {
    /** The official schema document. */
    schema: { $id: string };
    /** Checks a resume against the schema, and reports through a callback. */
    validate(
      resume: unknown,
      callback: (errors: SchemaError[] | null, valid: boolean) => void,
    ): void;
  };

  export default jsonResume;
}
