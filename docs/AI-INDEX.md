# AI index — every public export in the IncloodSolutions toolkits

This file is a flat, greppable catalogue of everything the packages in this repository
export. Use it to check whether a helper already exists before writing a new one, and to
find the file it lives in.

- **Scope**: only symbols that are re-exported from a package's entry point are listed.
- **Source paths** are relative to the package directory.
- **Status tags**: `stub` = defined but empty / returns nothing useful; `broken` = will
  throw or fail as written; `not-exported` = defined in source but not reachable from the
  package entry point (documented here so you do not rely on it).
- Regenerate expectations: when you change an export, edit this file in the same commit.

Packages:

| Import path | Directory | Section |
| ----------- | --------- | ------- |
| `@incloodsolutions/toolkit` | `toolkit/` | [Core](#incloodsolutionstoolkit) |
| `@incloodsolutions/node-toolkit` | `node/` | [Node](#incloodsolutionsnode-toolkit) |
| `@incloodsolutions/react-toolkit` | `react/` | [React](#incloodsolutionsreact-toolkit) |
| `@incloodsolutions/devkit` | `devkit/` | [Devkit / AWS CDK](#incloodsolutionsdevkit) |
| `@incloodsolutions/angular-toolkit` | `angular/` | [Angular](#incloodsolutionsangular-toolkit) |

---

## @incloodsolutions/toolkit

Framework-agnostic. **No package-root export** — `@incloodsolutions/toolkit` alone does not
resolve; import a subpath. Internal barrel at `src/index.ts` (`constant`, `error`,
`utility`, `validator`, `interface`, `countries`) is used by tests only. Runtime deps: `axios`,
`csv-parse`, `handlebars`, `libphonenumber-js`, `nanoid`, `validator`, `xml2js`, `zod`. `uuid` is ESM-only, so it is a devDependency and is bundled into the build.

Published as tree-shakeable subpaths — one build per module, each with its own ESM + CJS +
`.d.ts`, mirroring the source folder: `@incloodsolutions/toolkit/{constant, error, utility,
validator, interface, countries}`. Configured in `packages/toolkit/tsup.config.ts` (`entry` map) and
`packages/toolkit/package.json` (`exports` + `typesVersions`, no `.` / `main` / `module` / `types`).

### Constants — `src/constant/index.ts`

| Symbol | Kind | Summary |
| ------ | ---- | ------- |
| `ResponseMessageEnum` | const object + type | Standard user-facing response/error messages; **each member's value is the message string**, so it can be returned or thrown directly (`throw new CustomException(ResponseMessageEnum.USER_NOT_FOUND, 404)`). ~60 members grouped by concern: General, CRUD, Authentication, Authorization, User, Password, Email, Status, Files, Pagination / Search. Some values are deliberately duplicated (e.g. `WRONG_PASSWORD` / `INVALID_CREDENTIALS`). |

### Errors — `src/error/index.ts`

| Symbol | Kind | Summary |
| ------ | ---- | ------- |
| `CustomException` | class extends `Error` | `new CustomException(error: string \| Error \| unknown, statusCode = 400, options?: ErrorOptions)`. Normalises any input to `{ message, status, statusCode, cause? }`. `name` is always `"CustomException"`. Preserves a wrapped error's stack. |

### Utilities — `src/utility/index.ts`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `isIsoDate` | `(date: string) => boolean` | True if the string is an ISO 8601 date or date-time. |
| `generateISODate` | `(date?: string \| number \| Date) => string` | ISO string for the given date, or now. |
| `generateRandomId` | `({ length?: number; variant?: 'alphabet' \| 'numeric' \| 'alphanumeric' }) => string` | Random ID; defaults length 6, `numeric`. `alphanumeric` alternates letters/digits. |
| `generateNanoid` | `(size?: number) => string` | `nanoid` wrapper, default length 10. |
| `transformText` | `({ text: string; trim?: boolean; format?: 'uppercase' \| 'lowercase' \| 'titlecase' \| 'capitalize' \| 'kebab' }) => string` | Reformats a string. |
| `containsUUID` | `(input: string) => boolean` | True if the string contains a v1–v5 UUID. |
| `isValidUUID` | `(uuid: string) => boolean` | `uuid` package validation. Moved here from node-toolkit. |
| `generateCustomUUID` | `({ asUpperCase?: boolean; symbol?: string; version?: 4 \| 7 }) => string` | UUID (v7 default); optionally replace `-` and upper-case. Moved here from node-toolkit. |
| `sendHttpRequest` | `<TResponse, TBody>(options: AxiosRequestConfig<TBody>) => Promise<TResponse>` | Axios call resolving to `response.data`; rethrows a normalised error object. |
| `parsePhonenumber` | `(phoneNumber: string, options?: { throwUnfound?: boolean; defaultCountry?: CountryCode; defaultCallingCode?: string; extract?: boolean }) => PhoneNumber \| undefined` | Parse with `libphonenumber-js`; prefixes `+`. `undefined` on failure unless `throwUnfound`. |
| `sanitizeObject` | `<TData>({ data: TData; keysToRemove?: (keyof TData)[] }) => TData` | Recursively drops `undefined`, `null`, `''`, `'undefined'` values. |
| `generateDateInNumber` | `({ date?: string \| number \| Date; withSeparation?: boolean }) => string` | Compact numeric timestamp, e.g. `20240412010255666`. |
| `cloneDeep` | `<TData>(data: TData) => TData` | Deep clone via `structuredClone`; primitives returned as-is. |
| `removeDuplicates` | `<TData extends any[]>(dataList: TData, property?: string[]) => TData` | De-duplicate an array; pass keys for object de-dup. |
| `sendMessageToTelegram` | `({ chatId: string; secret: string; message: string }) => Promise<unknown>` | Send a Markdown message via the Telegram Bot API. |
| `encodeUrlComponent` | `<TData>(data: TData) => string` | `encodeURIComponent`, JSON-stringifying non-strings. |
| `decodeUrlComponent` | `<TType>(data: string) => TType` | Inverse of `encodeUrlComponent`. |
| `xmlToJson` | `<TResponse>(xmlData: string, options: ParserOptions) => Promise<TResponse>` | Parse XML to object (`xml2js`). |
| `jsonToXml` | `<TData>(dataObject: TData, options: BuilderOptions) => Promise<string>` | Build XML from object (`xml2js`). |
| `detectDuplicateProperties` | `<TObject>({ data: TObject; parentKey?: string }) => void` | Throws `CustomException` if a dotted key path repeats. |
| `compileHtmlWithHandlebar` | `<TData>({ data: TData; htmlString: string; compileOptions?: CompileOptions; runtimeOptions?: RuntimeOptions }) => string` | Compile + render a Handlebars template. |
| `consoleLog` | `({ context: string; message: string; data?: any; options?: { prettify?: boolean } }) => void` | Formatted `console.log` (`LOG [context] message`, payload as a second argument) with optional ANSI colour. |
| `fetchGoogleSheet` | `({ sheetId: string; gid?: string }) => Promise<string>` | Fetches a public Google Sheet as raw CSV text via its `/export` endpoint (`sendHttpRequest<string>` under the hood — the `text/csv` response is never JSON-parsed). No authentication — the sheet must be shared as "Anyone with the link can view"; `gid` selects a specific tab, otherwise the default sheet is exported. A private sheet returns an HTML sign-in page with status `200` rather than failing. |
| `isDispasableEmail` | `(email: string, options?: { trustedDomains?: string[]; enableDebug?: boolean }) => Promise<boolean>` | `true` when the email's domain (or a parent domain) is on the community `disposable-email-domains` blocklist, downloaded on each call. Well-known providers (gmail, outlook, protonmail, ...) and `options.trustedDomains` skip the download and return `false`. Returns `false` for a missing or domain-less address. Throws if the blocklist cannot be downloaded. |

### Validation schemas (Zod) — `src/validator/index.ts`

Schema instances (use directly): `UuidValidationSchema`, `EmailValidationSchema`,
`UrlValidationSchema`, `DateTimeValidationSchema` (ISO datetime), `BooleanValidationSchema`.

Factory functions (call to get a schema):

| Symbol | Defaults |
| ------ | -------- |
| `PasswordValidationSchema(min = 6, max = 100)` | length-bounded string |
| `RequiredStringValidationSchema()` | trimmed, min 1 |
| `NameValidationSchema(min = 2, max = 100)` | trimmed |
| `FirstNameValidationSchema`, `LastNameValidationSchema` | aliases of `NameValidationSchema` |
| `UsernameValidationSchema()` | 3–30, `[a-zA-Z0-9_]` |
| `PhoneNumberValidationSchema()` | 7–20 chars |
| `SlugValidationSchema()` | lowercase hyphenated |
| `HexColorValidationSchema()` | `#rgb` / `#rrggbb` |
| `OtpValidationSchema(length = 6)` | digit string of fixed length |
| `TokenValidationSchema()` | non-empty string |
| `DescriptionValidationSchema(max = 1000)` | trimmed, max length |
| `PositiveNumberValidationSchema()` | number > 0 |
| `NonNegativeNumberValidationSchema()` | number ≥ 0 |
| `PageValidationSchema()` | integer ≥ 1 |
| `PageSizeValidationSchema(max = 100)` | integer 1–max |
| `SearchQueryValidationSchema(max = 200)` | trimmed, max length |
| `CountryCodeValidationSchema()` | 2 chars, upper-cased |
| `CurrencyCodeValidationSchema()` | 3 chars, upper-cased |
| `LanguageCodeValidationSchema()` | 2–10 chars |
| `MimeTypeValidationSchema()` | `type/subtype` pattern |
| `FileExtensionValidationSchema()` | alphanumeric |
| `IpAddressValidationSchema()` | IPv4 or IPv6 |
| `LatitudeValidationSchema()` | number −90..90 |
| `LongitudeValidationSchema()` | number −180..180 |

### Validator predicates — `src/validator/index.ts`

Every predicate/sanitiser from [`validator`](https://github.com/validatorjs/validator.js) is
re-exported, including: `isEmail`, `isURL`, `isUUID`, `isEmpty`, `isJWT`, `isJSON`,
`isMongoId`, `isCreditCard`, `isStrongPassword`, `isMobilePhone`, `isPostalCode`, `isSlug`,
`isHexColor`, `isIP`, `isFQDN`, `isISO8601`, `isRFC3339`, `isBase64`, `isDecimal`,
`isNumeric`, `isAlpha`, `isAlphanumeric`, `isLength`, `isStrongPassword`, `contains`,
`equals`, `matches`, `normalizeEmail`, `trim`, `ltrim`, `rtrim`, `escape`, `unescape`,
`blacklist`, `whitelist`, `stripLow`, `toBoolean`, `toDate`, `toFloat`, `toInt`, plus the
ISO-standard checks (`isISO31661Alpha2`, `isISO31661Alpha3`, `isISO4217`, `isISO6391`,
`isISO15924`, `isISO6346`, `isABARouting`, `isIBAN`, `isBIC`, `isVAT`, `isTaxID`,
`isIMEI`, `isEAN`, `isISBN`, `isISIN`, `isISSN`, `isISRC`, `isULID`, `isEthereumAddress`,
`isBtcAddress`, `isDataURI`, `isMagnetURI`, `isMimeType`, `isSemVer`, `isLicensePlate`,
`isLocale`, `isTime`, `isLatLong`, `isPort`, `isMACAddress`, `isMD5`, `isHash`, and more).
The type namespace is re-exported as `ValidatorTypes`.

### Interfaces, constants, and types — `src/interface/index.ts`

| Symbol | Kind | Shape / summary |
| ------ | ---- | --------------- |
| `IBaseId<TType = string>` | interface | `{ id: TType }` |
| `IBaseName` | interface | `{ name: string }` |
| `IBaseEntityName<TEntity>` | interface | `{ entityName: TEntity }` |
| `IBaseIsActive` | interface | `{ isActive: boolean }` |
| `IBaseRoles<TType = string>` | interface | `{ roles: TType[] }` |
| `IBaseTimestamp<TType = string>` | interface | `{ timestamp: TType }` |
| `IBaseRecordProgress<TProgress>` | interface | `{ progress: TProgress[] }` |
| `IBaseStatus<TStatus>` | interface | `{ status: TStatus }` |
| `IBaseAmount<TType = number>` | interface | `{ amount: TType }` |
| `IBaseDescription` | interface | `{ description: string }` |
| `IBasePassword` | interface | `{ password: string }` |
| `IBaseReferenceId<TType = string>` | interface | `{ referenceId: TType }` |
| `IBaseBusiness<TBusiness, TType = string>` | interface | `{ businessId: TType; business?: TBusiness }` |
| `IBaseStore<TStore, TType = string>` | interface | `{ storeId: TType; store?: TStore }` |
| `IBaseCustomer<TCustomer, TType = string>` | interface | `{ customerId: TType; customer?: TCustomer }` |
| `IBaseDelete<TDeleter, TType = string>` | interface | soft-delete metadata: `isDeleted`, `deletedAtDate?`, `deletedByUserId?`, `deletedBy?` |
| `IBaseCreator<TCreator, TType = string>` | interface | creation metadata: `createdAtDate`, `createdByUserId?`, `createdBy?` |
| `IBaseEditor<TModifier, TType = string>` | interface | last-modified metadata: `lastModifiedAtDate?`, `lastModifiedByUserId?`, `lastModifiedBy?` |
| `IBaseEnableDebug` | interface | `{ enableDebug: boolean }` |
| `IBaseErrorResponse` | interface | extends `IBaseTimestamp`; `{ path, method, message, success?, statusCode }` |
| `AppEnvironmentEnum` | const object + type | `QA`, `TEST`, `LOCAL`, `STAGING`, `PRODUCTION`, `DEVELOPMENT` |
| `AppEnvironmentType` | type | string-literal union of `AppEnvironmentEnum` values |
| `ExtractValueTypes<TEntity>` | type | union of a type's value types |
| `ObjectType<TValue = any, TKey extends string \| number \| symbol = string>` | type | `Record<TKey, TValue>` |
| `SortOrderType` | type | `'ascending' \| 'descending'` |

### Countries and money — `src/countries/index.ts` (subpath `countries`)

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `countries` / `ICountry` | `ICountry[]` | Country data (copied from workinance `shared/src/data/countries.ts`): ISO codes, flag emoji, phone code, IANA timezones, currency code/name/symbol/numeric/minor units. |
| `CountryCodeEnum` / `CurrencyCodeEnum` | const object + type | Built from `countries` at load, so they never drift from the data: members are named after the code (`CountryCodeEnum.NG`, `CurrencyCodeEnum.NGN`), and each name is also a string-literal union type (`CountryCode`, `CurrencyCode`). Not TypeScript `enum`s, which cannot be computed from an array. |
| `getCountryByCode` | `(countryCode: string) => ICountry \| undefined` | Alpha-2 or alpha-3 lookup, case-insensitive. |
| `getCurrencyByCountryCode` | `(countryCode: string) => ICountryCurrency \| undefined` | The country's currency. |
| `timezones` / `ITimezone` | `ITimezone[]` | 598 IANA timezones incl. deprecated aliases, from the countries-and-timezones package: `countries` (main country first), `utcOffset`/`dstOffset` minutes, `aliasOf`. |
| `getTimezone` | `(timezone: string) => ITimezone \| undefined` | Lookup by IANA name. |
| `detectCountry` | `({ timezone?; locale? } = {}) => ICountry \| undefined` | Locale region if it uses the timezone, else the timezone's main country, else the locale region. Defaults to the runtime's `Intl` values. |
| `formatMoney` | `(amountMinor: number, currencyCode: string, locale?: string) => string` | Minor units to localised money via `Intl.NumberFormat`, decimals from the data. |

---

## @incloodsolutions/node-toolkit

Node.js. **No package-root export** — `@incloodsolutions/node-toolkit` alone does not
resolve; import a subpath. Modules: `aws`, `config`, `gcp`, `interface`, `mongo`,
`utility` (internal barrel still at `src/index.ts` for tests). Depends on
`@incloodsolutions/toolkit` plus AWS SDK v3, `bcryptjs`, `bwip-js`, `class-transformer`,
`class-validator`, `crypto-js`, `handlebars`, `morgan`, `zod`. `express` and
`mongoose` are used in types and must be available in the host app.

Published as tree-shakeable subpaths — one build per module and sub-module, each with its
own ESM + CJS + `.d.ts` (AWS sub-modules are flattened to `aws-*`, everything else mirrors
the source folder):
`@incloodsolutions/node-toolkit/{aws, aws-lambda, aws-cli, aws-sdk, aws-sdk/s3, aws-sdk/ses,
aws-sdk/sns, aws-sdk/parameter, aws-sdk/dynamo-db, aws-sdk/event-bridge, gcp, mongo,
utility, config, interface}`. `aws-sdk` (bare) bundles every SDK wrapper together — prefer
a per-service leaf (`aws-sdk/s3`, …) unless you genuinely want all of them. Configured in
`packages/node/tsup.config.ts` (`entry` map) and `packages/node/package.json` (`exports` + `typesVersions`,
no `.` / `main` / `module` / `types`).

### Serverless adapters — `src/aws/lambda/index.ts`, `src/gcp/function/index.ts`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `initLambdaFunctionHandler` | `({ app: Express \| INestAppInstance; event; context: Context; callback?; options? }) => Promise<any>` | Run an Express/NestJS app as an API Gateway v2 (or SNS/SQS/EventBridge) Lambda handler via `@codegenie/serverless-express`. Caches the instance across invocations. |
| `getCurrentLambdaInvocation` | `() => { context: Context; event }` | Current Lambda `context`/`event`; `null` fields outside Lambda. |
| `initGcpFunctionHandler` | `({ app: Express \| INestAppInstance; request: Request; response: Response }) => Promise<unknown>` | Run an Express/NestJS app as a GCP HTTP Function. |

### AWS SDK wrappers — `src/aws/sdk/` (subpath `aws-sdk/*`)

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `initS3ClientWrapper` | `({ bucketName: string; config?: S3ClientConfig }) => { uploadFile, getFile, generateSignedUrl, deleteFile }` | S3 helper. `generateSignedUrl({ fileName, commandType: 'read' \| 'create' \| 'delete', expiresIn? })`. |
| `initSesClientWrapper` | `({ sourceEmail: string; config?: SESClientConfig }) => { sendEmail }` | `sendEmail({ subject, message: { content, type?: 'html' \| 'text', charset? }, receivers: string[] })`. |
| `initSnsClientWrapper` | `({ config: SNSClientConfig }) => { sendSnsMessage, sendSms, sendBatchMessage }` | SNS topic publish, SMS, and batch publish. |
| `initSsmParameterClientWrapper` | `(params?: { config?: SSMClientConfig }) => { getParameter, getParameters, getParametersByPath }` | SSM Parameter Store reads (`src/aws/sdk/parameter.ts`, subpath `aws-sdk/parameter`). `getParameter({ name, withDecryption? })` → value or `undefined`; `getParameters({ names, withDecryption? })` → `{ values, invalidParameterNames }` (max 10 names, AWS limit); `getParametersByPath({ path, recursive?, withDecryption? })` → every value under the path, auto-paginated. `withDecryption` defaults to `true` on all three. |
| `initDynamoDbClientWrapper` | `<TType, TIndex>(options: { tableName; schema: ZodObject; compositePrimaryKeyOptions?; config?; validationOptions?; translationConfig?; options? }) => { put, query, getOne, getMany, updateOne, delete }` | DynamoDB DocumentClient CRUD wrapper with auto primary-key generation (`uuid` / `timestampUuid` / `epochTimestamp` / `none`), reserved-word handling (now the full ~573-word official DynamoDB list, matched case-insensitively — was a hand-picked 5-word list), projections, `contains` search, and full pagination in `query`/`getMany`. `schema` is a Zod object — class-validator support was removed. `options.validationOptions` is currently unused/reserved (its type, `ParseContext<$ZodIssue>`, looks like a leftover from an in-progress edit). `put` and `updateOne` both validate via a private `validate` closure before writing (debug-logged when `options.options.enableDebug`); `updateOne` always validates against the schema made partial (rebuilt from its shape, so refinements are dropped). **Known issue**: `put`/`updateOne` write/return the *parsed* Zod output, not the original `data` — since Zod drops unknown keys, the auto-generated primary key and `createdAtDate` are silently stripped unless the schema also declares them. |
| `initEventBridgeClientWrapper` | `() => {}` | **stub** — placeholder, returns `{}`. |
| `uploadToS3ViaCli` | `({}) => void` | **stub** — empty (`src/aws/cli/scripts/index.ts`). |

### Config — `src/config/index.ts`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `initEnvironmentVariables` | `<TSchema>(schema: { [K in keyof TSchema]: { required?: boolean; defaultValue?: string \| number \| boolean } }, options?: { envPath?: string; includeAllVariables?: boolean; enableDebug?: boolean }) => TSchema & IBaseEnvironmentVariable` | Read + validate `process.env` without `dotenv`. Throws `CustomException` for a missing required var with no default; caches results. |

### MongoDB / Mongoose — `src/mongo/`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `initMongooseConnection` | `(params?: { url?: string; options?: { retries?: number; retryDelayMs?: number; enableDebug?: boolean }; connectionOptions?: ConnectOptions }) => Promise<{ connection: Connection; closeConnection: () => Promise<void> }>` | Globally-cached singleton connection tuned for serverless (pool size 1, retries, stale-connection ping). Defaults URL to `process.env.MONGO_DATABASE_URL`. |
| `initMongooseSchema` | `<TModel>(fields: SchemaDefinition<TModel>, options?: SchemaOptions<TModel>) => Schema<TModel>` | `new Schema` with `strict: 'throw'` and virtuals on in `toJSON`/`toObject` by default. |
| `BaseSchemaEntity` | class | **not-exported** — `mongo/types` is commented out in `mongo/index.ts`. Implements `IBaseCreator & IBaseDelete & IBaseEditor` with class-validator decorators. |

### Utilities — `src/utility/index.ts`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `sanitizeObject` | `<TData>({ data; keysToRemove? }) => TData` | Same as the core helper (re-implemented here). |
| `encryptData` | `<TData>({ data?; secret; type?: 'hmacSha512' \| 'aes256' \| 'sha512' \| 'sha256'; enableDebug? }) => string` | Encrypt/hash with `crypto-js`. |
| `decryptData` | `<TResponse>({ hashedData; secret; type?: 'aes256'; enableDebug? }) => TResponse` | AES-256 decrypt + JSON parse. |
| `getIpAddress` | `(req: express.Request) => string` | Best client IP from `x-forwarded-for` / socket / `req.ip`. |
| `hashWithBcrypt` | `(data: string, saltRounds?: number) => Promise<string>` | bcrypt hash. |
| `validateHashWithBcrypt` | `(plainData: string, hashedData: string) => Promise<boolean>` | bcrypt compare. |
| `writeFileToLambda` | `({ filePath?: string; file: string \| ArrayBufferView \| File }) => Promise<string>` | Write into Lambda `/tmp`; throws outside Lambda. |
| `readFileFromLambda` | `(fileName: string) => Promise<Buffer>` | Read from Lambda `/tmp`. |
| `isLambdaEnvironment` | `() => boolean` | True when `LAMBDA_TASK_ROOT` + `AWS_LAMBDA_FUNCTION_NAME` are set. |
| `apiResult` | `<TBody>(apiResponse: IBaseApiResult<TBody>) => Readonly<IBaseApiResult>` | Freeze/normalise an API result object. |
| `returnApiResponse` | `<TBody>(res: express.Response, data: IBaseApiResult<TBody>, statusCode = 200) => Response` | Send `{ success, statusCode, ...data.data }`. |
| `returnApiOverview` | `({ name; docsUrl?; primaryColor?; description? }) => string` | HTML "API overview" landing page string. |
| `isValidMongoId` | `(data: string \| object \| ObjectId) => boolean` | Strict Mongo ObjectId check. |
| `initCustomLogger` | `(context?: string) => { log, info, debug, error }` | Timestamped console logger. |
| `reqResLogger` | `({ formats?: string[]; options?: morgan.Options }) => RequestHandler` | `morgan` middleware with request-id and Lambda invocation-id tokens. |
| `validateDataWithClassValidator` | `<TData, TSchema>(schema: ClassConstructor<TSchema>, data: TData, options: { validatorOptions; transformOptions }) => Promise<TSchema>` | class-transformer + class-validator; throws `CustomException`. |
| `normalizeMongooseData` | `<TData>(data: TData) => TData` | Shallow: ObjectId → string, add `id` from `_id`. |
| `normalizeMongooseData_v2` | `<T>(data: T) => T` | Deep recursive variant (arrays + nested objects). |
| `isNestApplication` | `(instance) => instance is INestAppInstance` | Type guard for a Nest app instance. |
| `generateQrBarcode` | `<TData>(qrData: TData, options?: { type?: 'qrcode' \| 'barcode'; renderOptions: RenderOptions }) => Promise<string>` | `data:image/png;base64,...` QR code or Code128 barcode (`bwip-js`). |

### Interfaces and types — `src/interface/index.ts`

| Symbol | Kind | Summary |
| ------ | ---- | ------- |
| `IBaseEnvironmentVariable` | interface | Common env vars: `MONGO_DATABASE_URL?`, `TELEGRAM_BOT_TOKEN?`, `NODE_ENV`, `LOG_LEVEL?`, `PORT?`. |
| `IBaseApiResult<TData = any>` | interface | `{ data?: TData; message?: string; error?: IBaseErrorResponse }`. |
| `MongoIdType` | type | `ObjectId \| string`. |
| `IBaseMongoDocument<TType = string>` | interface | Mongoose `Document` with typed string `id`. |
| `SortOrderType` | type | `'ascending' \| 'descending'` (also in core). |
| `INestAppInstance` | interface | `{ init(): Promise<void>; getHttpAdapter(): { getInstance(): Express } }`. |

---

## @incloodsolutions/react-toolkit

React 18+. **No package-root export**: `@incloodsolutions/react-toolkit` alone does not resolve; import a subpath (`/hooks`, `/utilities`, `/validators`, `/types`), each built as its own ESM bundle + `.d.ts` (configured in `packages/react/tsup.config.ts` and `packages/react/package.json` `exports` + `typesVersions`). The internal barrel `src/index.ts` → `hooks`, `types`, `utilities`, `validators`
(`components` is commented out — the directory has been deleted; `src/config` and
`src/constant` have been deleted outright). Peer deps: `react`, `react-dom`. Bundled: `clsx`,
`tailwind-merge`, `react-hook-form`, `@hookform/resolvers`, `zod`, `usehooks-ts`,
`react-use` (`localforage` and `radix-ui` are also declared as dependencies but are
currently unused, left over from the removed modules).

### Hooks — `src/hooks/`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `useKeyEvent` | `({ combinations: { keys: string[]; matchAll?: boolean }; eventType?: keyof DocumentEventMap; returnedAction: () => void }) => void` | Run an action on a key or key-combination. |
| `usePageMetadata` | `({ title?; description?; backgroundImageUrl?; backgroundStyle?; ogImage?; twitterCardType? }) => void` | Set document title, description, OG/Twitter meta tags, and optional `body` background; reverts on unmount. |
| `useCustomReactHookForm` | `<TFieldValues, TContext, TTransformedValues>(resolver: Resolver<TFieldValues, TContext, TTransformedValues>, props?: Omit<UseFormProps<TFieldValues, TContext, TTransformedValues>, 'resolver'>) => UseFormReturn<TFieldValues, TContext, TTransformedValues>` | `react-hook-form` `useForm` with `mode: 'all'` by default and a required `resolver`. Defined in `src/hooks/useHookForm.ts`, re-exported from `hooks/index.ts`. |

`hooks/index.ts` also re-exports **the entire `usehooks-ts` API**, and a large set of
`react-use` hooks. Names that collide with `usehooks-ts` are re-exported from `react-use`
with a `2` suffix: `useBoolean2`, `useCopyToClipboard2`, `useCounter2`, `useHover2`,
`useInterval2`. Other `react-use` hooks are re-exported under their original names, e.g.
`useAsync`, `useAsyncFn`, `useDebounce`, `useThrottle`, `useLocalStorage`, `useSessionStorage`,
`useCookie`, `useGeolocation`, `useBattery`, `useNetworkState`, `useMedia`, `useMeasure`,
`useClickAway`, `useFullscreen`, `useIdle`, `usePrevious`, `useMountedState`, `createBreakpoint`,
`createGlobalState`, and many more (see the file for the full list).

### Utilities — `src/utilities/index.ts`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `parseClassnames` | `(...klasses: ClassValue[]) => string` | `twMerge(clsx(...))` — merge class names with Tailwind conflict resolution. |
| `getScreenSize` | `() => 'mobile' \| 'tablet' \| 'desktop'` | Category from `window.innerWidth` (`<768`, `<1024`, else). |

### Form resolvers — `src/validators/index.ts`

| Symbol | Signature | Summary |
| ------ | --------- | ------- |
| `zodCustomResolver` | `<TSchema>(schema: TSchema, _: {}) => Resolver` | Wrap a Zod schema as a `react-hook-form` resolver. |
| `classValidatorCustomResolver` | `<TSchema>(schema: TSchema, _: {}) => Resolver<TSchema>` | Wrap a class-validator DTO as a resolver. |
| `EmailLoginValidationSchema` | `() => ZodObject` | Factory for `z.object({ email: email(), password: string().min(6).max(100) })`. |
| `UsernameLoginValidationSchema` | `() => ZodObject` | Factory for `z.object({ username: string().min(2).max(100), password: string().min(6).max(100) })`. |

### Types — `src/types/index.ts`

| Symbol | Summary |
| ------ | ------- |
| `ViteModeType` | `'development' \| 'qa' \| 'staging' \| 'production'`. |

**Removed in a later refactor** (kept here for history — do not re-add without the user
asking): `src/components/` (`FormLayoutComponent`, a radix `Primitive.form` wrapper around
`react-hook-form`), `src/hooks/useCustomNavigation.ts` (a React Router navigation wrapper),
`src/config/index.ts` (`getViteConfiguration`), and `src/constant/index.ts` (~15k lines of
emoji data). `src/index.ts` still has a dangling, commented-out
`export * from './components'` pointing at the deleted directory.

---

## @incloodsolutions/devkit

Node.js + AWS CDK v2. **No package-root export** — `@incloodsolutions/devkit` alone does
not resolve; import a subpath. Internal barrel still at `src/index.ts` (`aws` →
`cdk` (`constructs` + `stacks`) + `types`) for tests. Depends on `aws-cdk-lib`,
`constructs`, `esbuild`, `@incloodsolutions/toolkit`. `src/utility`, `src/lint`,
`src/prettier`, and `src/aws/cli` are present but empty.

Published as tree-shakeable subpaths — one build per leaf item only, each with its own
ESM + CJS + `.d.ts`: `@incloodsolutions/devkit/aws-cdk/constructs/<name>` for every
construct (`lambda`, `dynamo-db`, `s3`, `api-gateway`, `api-gateway-v2`,
`api-gateway-websocket`, `cloudfront`, `cloudwatch`, `event-bridge`, `lambda-authorizer`,
`lambda-authorizer-v2`, `lambda-layer`, `role-policy`, `route53`, `s3-deployment`, `sns`,
`sqs`, `vpc`), `@incloodsolutions/devkit/aws-cdk/stacks/<name>` for every stack (`lambda-api`,
`lambda-layer`), and `@incloodsolutions/devkit/aws-types`, with the
`-construct`/`-stack` suffix dropped. Deliberately **no** `aws-cdk`, `aws-cdk/constructs`,
or `aws-cdk/stacks` barrel subpath — each would re-bundle every construct or every stack
into one artifact, defeating tree-shaking; `@incloodsolutions/devkit/aws` remains the sole
"everything" escape hatch. Configured in
`packages/devkit/tsup.config.ts` (`entry` map) and `packages/devkit/package.json` (`exports` +
`typesVersions`, no `.` / `main` / `module` / `types`).

### CDK constructs — `src/aws/cdk/constructs/`

Every construct extends `constructs.Construct`, takes `(scope, id, props)` where `props`
is based on `IBaseCdkConstructProps`, applies opinionated defaults, and emits a `CfnOutput`.

The construct's main resource is created under the child id `'Default'` (`<construct id>/Default`),
for every construct except `BaseSnsConstruct`: CDK names the SNS-to-Lambda subscription it creates
inside the function after the topic's id, and `<function>/Default` would collide with the function's
own CloudFormation logical id, so the topic keeps the construct's own `id`. Importing an existing
resource (`fromExisting...`) uses `<id>-Name`, `<id>-Arn` or `<id>-Attribute` instead.

| Symbol | Source file | Creates |
| ------ | ----------- | ------- |
| `BaseLambdaConstruct` | `lambda-construct.ts` | `aws-lambda.Function`. Defaults: Node.js 24, ARM64, 1024 MB, `Code.fromAsset('dist')`, handler `lambda.handler`, timeout 30 s in production / 15 s otherwise, source maps on, injects `NODE_ENV` from `stage`. Validates env vars for duplicates. Exposes `.function`. |
| `BaseLambdaLayerConstruct` | `lambda-layer-construct.ts` | `aws-lambda.LayerVersion`. |
| `BaseApiGatewayConstruct` | `api-gateway-construct.ts` | REST `aws-apigateway.RestApi` with Lambda integration. |
| `BaseApiGatewayV2Construct` | `api-gateway-v2-construct.ts` | HTTP `aws-apigatewayv2.HttpApi` with Lambda integration and CORS. |
| `BaseApiGatewayWebSocketConstruct` | `api-gateway-websocket-construct.ts` | `aws-apigatewayv2.WebSocketApi` + stage with Lambda route integrations. |
| `BaseLambdaAuthoriserConstruct` | `lambda-authorizer-construct.ts` | `aws-apigateway.TokenAuthorizer` (REST). |
| `BaseLambdaAuthoriserV2Construct` | `lambda-authorizer-v2-construct.ts` | `aws-apigatewayv2-authorizers.HttpLambdaAuthorizer` (HTTP API). |
| `BaseDynamoDBConstruct` | `dynamo-db-construct.ts` | `aws-dynamodb.Table` with GSI/LSI support. |
| `BaseS3Construct` | `s3-construct.ts` | `aws-s3.Bucket`. |
| `BaseS3DeploymentConstruct` | `s3-deployment-construct.ts` | S3 bucket + CloudFront distribution + `BucketDeployment` for a static site. |
| `BaseCloudfrontConstruct` | `cloudfront-construct.ts` | `aws-cloudfront.Distribution`. |
| `BaseCloudwatchLogGroupConstruct` | `cloudwatch-construct.ts` | `aws-logs.LogGroup`. |
| `BaseSnsConstruct` | `sns-construct.ts` | `aws-sns.Topic` with optional Lambda subscription. |
| `BaseSqsConstruct` | `sqs-construct.ts` | `aws-sqs.Queue` with optional Lambda event-source mapping. |
| `BaseEventBridgeConstruct` | `event-bridge-construct.ts` | `aws-events.Rule` with Lambda target. |
| `BaseVpcConstruct` | `vpc-construct.ts` | `aws-ec2.Vpc`. |
| `BaseRolePolicyConstruct` | `role-policy-construct.ts` | `aws-iam.Role` + `PolicyStatement` / `ManagedPolicy`. |
| `BaseRoute53Construct` | `route53-construct.ts` | `aws-route53.HostedZone` — created, imported by attributes, or looked up by domain name (exactly one of `hostedZoneOptions` / `fromExistingHostedZoneAttributes` / `fromLookupOptions` required, else throws). Optionally attaches `ARecord` / `AaaaRecord` / `CnameRecord` / `TxtRecord` entries via `aRecords` / `aaaaRecords` / `cnameRecords` / `txtRecords`. Exposes `.hostedZone` and a `Route53HostedZoneId` output. |

### CDK stacks — `src/aws/cdk/stacks/`

Each is a `Stack` subclass, `(scope, id, props)` where `props` is based on
`IBaseStackProps<TStackOptions>`, that wires a few `Base*` constructs together.
| Symbol | Source file | Wires together |
| ------ | ----------- | --------------- |
| `BaseLambdaApiStack` | `lambda-api-stack.ts` | `BaseLambdaConstruct` plus optional `triggers` (each needs `isEnabled: true`): HTTP API (`apiGatewayV2`, with a `/{proxy+}` catch-all route), WebSocket API (`apiGatewayWebSocket`, stage named after `stage`), EventBridge rule, SNS topic, SQS queue, S3 bucket (new or existing, `events`/`filters` invoke the function) and DynamoDB table (new or existing; grants access, sets `DYNAMODB_TABLE_NAME`, stream invokes the function). `security.vpc` creates a VPC for the function. Imported layers via `lambdaOptions.extraLayers` (ARN from `name` + `version`, account falls back to the deploying account); extra IAM statements via `policies`. `stackName` is required and at least one trigger must be enabled. |
| `BaseLambdaLayerStack` | `lambda-layer-stack.ts` | Standalone `BaseLambdaLayerConstruct`, published with its own asset bucket (`DefaultStackSynthesizer({ bucketPrefix: 'layer/' })`) so other stacks can import the layer by ARN. Defaults `env.region` to `us-east-1`. |

### Types — `src/aws/types/index.ts`

| Symbol | Kind | Summary |
| ------ | ---- | ------- |
| `IBaseConstruct` | interface | extends `IBaseEnableDebug`. |
| `IBaseCdkConstructProps<TOptions = any>` | interface | `{ stage?: AppEnvironmentType; options?: TOptions; stackName?: string; appName?: string; enableDebug?: boolean }` (all readonly). |
| `IBaseStackProps<TStackOptions = any>` | interface | Extends CDK `StackProps`; adds a **required** `stackOptions: { stage: AppEnvironmentType } & TStackOptions & Partial<IBaseEnableDebug>`. |

---

## @incloodsolutions/angular-toolkit

Angular 21+ (`ng-packagr` workspace at `angular/`, library at
`packages/angular/projects/toolkit/`). Entry point: `src/public-api.ts` → `lib/services`.

| Symbol | Kind | Summary |
| ------ | ---- | ------- |
| `StorageService` | `@Injectable({ providedIn: 'root' })` class | **stub** — currently has no members. |

This package is a published placeholder; there is no usable API yet. The example in its
README (`UntilDestroy`, `untilDestroyed`) is aspirational and not implemented.
