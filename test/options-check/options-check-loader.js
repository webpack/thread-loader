const schema = {
  type: 'object',
  properties: { name: { type: 'string' } },
  additionalProperties: false,
};

const titledSchema = { ...schema, title: 'Titled Loader query' };

const trusting = (value) => value.trusted === true;

const modes = {
  // the check in the configuration's place
  check: (context) => context.getOptions(schema, trusting),
  // the check last, after the configuration
  configuration: (context) =>
    context.getOptions(
      schema,
      { name: 'Named Loader', baseDataPath: 'query' },
      trusting,
    ),
  // a function returning the schema, read only when the check fails
  lazy: (context) =>
    context.getOptions(() => {
      if (context.getOptions().trusted === true) {
        throw new Error('the schema was read although the check passed');
      }

      return schema;
    }, trusting),
  title: (context) => context.getOptions(titledSchema),
  // a check that rejects what the schema accepts
  stale: (context) => context.getOptions(schema, () => false),
};

module.exports = function optionsCheckLoader() {
  const options = modes[this.resourceQuery.slice(1)](this);

  return `module.exports = ${JSON.stringify(options)};`;
};
