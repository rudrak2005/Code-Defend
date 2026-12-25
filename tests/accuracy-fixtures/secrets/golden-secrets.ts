export interface SecretFixture {
  id: string;
  code: string;
  /** Substring that MUST NOT remain in redactedCode. */
  secretFragment: string;
}

export interface NormalCodeFixture {
  id: string;
  code: string;
}

/**
 * 20 synthetic secret fixtures (built via join so static scanners don't flag test fixtures).
 */
export const SYNTHETIC_SECRET_FIXTURES: SecretFixture[] = [
  {
    id: "01-github-classic-ghp",
    secretFragment: ["ghp", "_9aB8cD7eF6gH5iJ4kL3mN2oP1qR0sT9uV8wX"].join(""),
    code: `const t = "${["ghp", "_9aB8cD7eF6gH5iJ4kL3mN2oP1qR0sT9uV8wX"].join("")}";`,
  },
  {
    id: "02-github-fine-grained-pat",
    secretFragment: ["github_pat", "_11ABCDEF001234567890_ZyXwVuTsRqPoNmLkJiHgFeDcBa"].join(""),
    code: `const pat = "${["github_pat", "_11ABCDEF001234567890_ZyXwVuTsRqPoNmLkJiHgFeDcBa"].join("")}";`,
  },
  {
    id: "03-google-api-key",
    secretFragment: ["AIza", "SyFakeTestKey9876543210abcdefghijkl"].join(""),
    code: `const g = "${["AIza", "SyFakeTestKey9876543210abcdefghijkl"].join("")}";`,
  },
  {
    id: "04-openai-sk-key",
    secretFragment: ["sk", "-FakeOpenAiKey9876543210AbCdEfGhIj"].join(""),
    code: `const o = "${["sk", "-FakeOpenAiKey9876543210AbCdEfGhIj"].join("")}";`,
  },
  {
    id: "05-openai-project-key",
    secretFragment: ["sk-proj", "-SyntheticProjKey1234567890AbCdEf"].join(""),
    code: `const op = "${["sk-proj", "-SyntheticProjKey1234567890AbCdEf"].join("")}";`,
  },
  {
    id: "06-anthropic-key",
    secretFragment: ["sk-ant", "-SyntheticAntKey1234567890XyZabc"].join(""),
    code: `const ak = "${["sk-ant", "-SyntheticAntKey1234567890XyZabc"].join("")}";`,
  },
  {
    id: "07-aws-akia",
    secretFragment: ["AKIA", "IOSFODNN7EXAMPLE"].join(""),
    code: `const aws = "${["AKIA", "IOSFODNN7EXAMPLE"].join("")}";`,
  },
  {
    id: "08-aws-asia",
    secretFragment: ["ASIA", "1234567890ABCDEF"].join(""),
    code: `const sts = "${["ASIA", "1234567890ABCDEF"].join("")}";`,
  },
  {
    id: "09-jwt-token",
    secretFragment: [
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
      "eyJzdWIiOiIxMjM0NTY3ODkwIn0",
      "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
    ].join("."),
    code: `const j = "${["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"].join(".")}";`,
  },
  {
    id: "10-bearer-opaque-token",
    secretFragment: "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6",
    code: `const hdr = "Bearer a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6";`,
  },
  {
    id: "11-pem-private-key",
    secretFragment: "FAKE_PRIVATE_KEY_BODY_MATERIAL",
    code: [
      ["-----BEGIN ", "RSA PRIVATE KEY-----"].join(""),
      "FAKE_PRIVATE_KEY_BODY_MATERIAL",
      ["-----END ", "RSA PRIVATE KEY-----"].join(""),
    ].join("\n"),
  },
  {
    id: "12-postgres-uri",
    secretFragment: "SuperSecretDbPass99",
    code: `const db = "${["postgres", "://admin:SuperSecretDbPass99@db.example.com:5432/app"].join("")}";`,
  },
  {
    id: "13-mongodb-uri",
    secretFragment: "MongoPassWord8844",
    code: `const mdb = "${["mongodb+srv", "://root:MongoPassWord8844@cluster.example.net/main"].join("")}";`,
  },
  {
    id: "14-redis-uri",
    secretFragment: "RedisAuthToken7722",
    code: `const rdb = "${["rediss", "://default:RedisAuthToken7722@cache.example.io:6379"].join("")}";`,
  },
  {
    id: "15-slack-bot-token",
    secretFragment: ["xoxb", "-123456789012-987654321098-FakeSlackTok"].join(""),
    code: `const slk = "${["xoxb", "-123456789012-987654321098-FakeSlackTok"].join("")}";`,
  },
  {
    id: "16-sendgrid-key",
    secretFragment: ["SG", ".abcdefghijklmnopqr", ".1234567890AbCdEfGhIjKlMn"].join(""),
    code: `const sg = "${["SG", ".abcdefghijklmnopqr", ".1234567890AbCdEfGhIjKlMn"].join("")}";`,
  },
  {
    id: "17-razorpay-live-key",
    secretFragment: ["rzp_live", "_Ab12Cd34Ef56Gh78"].join(""),
    code: `const rz = "${["rzp_live", "_Ab12Cd34Ef56Gh78"].join("")}";`,
  },
  {
    id: "18-entropy-api-secret",
    secretFragment: "9fK2mP7qX4vZ8bN1cR6tW3yL5dH0jS",
    code: `const apiSecret = "9fK2mP7qX4vZ8bN1cR6tW3yL5dH0jS";`,
  },
  {
    id: "19-entropy-webhook-token",
    secretFragment: "Qm8rT2vX9zA4cE7gJ1kL5nP0sU3wY6",
    code: `const webhook_token = "Qm8rT2vX9zA4cE7gJ1kL5nP0sU3wY6";`,
  },
  {
    id: "20-entropy-env-password",
    secretFragment: "X7pL2mQ9vB4nC8kR1jT5",
    code: `APP_DB_PASSWORD=X7pL2mQ9vB4nC8kR1jT5`,
  },
];

/**
 * 20 normal non-secret code strings (Tailwind classes, UUIDs, URLs, labels, fixtures).
 */
export const NORMAL_CODE_FIXTURES: NormalCodeFixture[] = [
  {
    id: "01-tailwind-button",
    code: `const className = "inline-flex items-center justify-center rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:opacity-90";`,
  },
  {
    id: "02-tailwind-card",
    code: `const cardStyle = "mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-20 text-center bg-zinc-950";`,
  },
  { id: "03-uuid-v4", code: `const sessionId = "550e8400-e29b-41d4-a716-446655440000";` },
  { id: "04-token-uuid", code: `const tokenId = "f47ac10b-58cc-4372-a567-0e02b2c3d479";` },
  {
    id: "05-auth-url",
    code: `const authUrl = "https://github.com/login/oauth/authorize?client_id=public_demo";`,
  },
  {
    id: "06-docs-url",
    code: `const docsUrl = "https://developers.cloudflare.com/workers/observability/logs/";`,
  },
  {
    id: "07-api-endpoint",
    code: `const endpoint = "https://api.github.com/repos/rudrak2005/Code-Defend/pulls/1";`,
  },
  {
    id: "08-error-message",
    code: `const message = "Authentication failed while refreshing session cookie from edge cache.";`,
  },
  {
    id: "09-sql-template",
    code: `const query = "SELECT id, repo_full_name, pr_number FROM defense_sessions WHERE passed = true";`,
  },
  { id: "10-file-path", code: `const grammarPath = "/wasm/tree-sitter-typescript.wasm";` },
  {
    id: "11-css-gradient",
    code: `const bg = "bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500";`,
  },
  { id: "12-mime-type", code: `const mime = "audio/webm;codecs=opus";` },
  { id: "13-react-label", code: `const label = "Start 60-Second Proof-of-Understanding Defense";` },
  {
    id: "14-base64-fixture-non-sensitive",
    code: `const sampleFixture = "SGVsbG8gd29ybGQsIHRoaXMgaXMgYSBwbGFpbiB0ZXh0IGZpeHR1cmUh";`,
  },
  { id: "15-regex-pattern", code: `const pattern = "^[a-z0-9]+(?:-[a-z0-9]+)*$";` },
  {
    id: "16-user-agent",
    code: `const userAgent = "CodeDefend-App/1.0 (+https://codedefend.dev)";`,
  },
  { id: "17-date-iso", code: `const timestamp = "2026-12-23T16:00:00.000Z";` },
  { id: "18-low-entropy-placeholder", code: `const apiKey = "aaaaaaaaaaaaaaaaaaaa";` },
  {
    id: "19-graphql-query",
    code: `const gql = "query GetDashboard($userId: ID!) { sessions(userId: $userId) { id score } }";`,
  },
  {
    id: "20-dpdp-notice",
    code: `const notice = "Zero raw source code and zero raw voice audio are retained on our servers.";`,
  },
];
