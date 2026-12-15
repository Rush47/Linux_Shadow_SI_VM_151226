import { generateOperatorToken, resolveOperatorToken } from '../src/core/Linux_Shadow_operatorToken.ts';

if (!process.stdout.isTTY || !process.stdin.isTTY) {
  console.error('Use a private interactive terminal; token output to logs or pipes is disabled.');
  process.exitCode = 1;
} else {
  const token = process.argv.includes('--generate') ? generateOperatorToken() : resolveOperatorToken();
  process.stdout.write('SVL_TOKEN_OPERATOR — przepisz do pola logowania lub prywatnego Secrets:\n' + token + '\n');
}
