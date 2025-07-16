# Firebase Studio

This is a NextJS starter in Firebase Studio.

To get started, take a look at src/app/page.tsx.

## Testing the Account Creation Worker

To test the core account creation logic directly from your terminal, you can run the provided test script. This is useful for debugging the signup flow without needing to use the web interface.

Run the following command in your terminal:

```bash
npx tsx src/lib/test-worker.ts
```

This will execute the `createAccount` function once and output detailed logs to the console and to the `src/logs` directory. If the process is successful, it will log a success message. If it fails, it will log the detailed error, helping you diagnose the problem.
