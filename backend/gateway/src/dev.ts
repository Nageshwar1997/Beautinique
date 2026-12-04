// `npm run dev`: the laptop's gateway from the source, started again on a change.
process.env['NODE_ENV'] ??= 'development';
await import('./main.ts');
