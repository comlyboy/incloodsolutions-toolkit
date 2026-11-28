import { App, Aws, DefaultStackSynthesizer, Stack } from 'aws-cdk-lib';
import {
	AddRoutesOptions,
	HttpApiProps,
	HttpMethod,
	WebSocketApiProps,
	WebSocketRouteOptions,
	WebSocketStageProps,
} from 'aws-cdk-lib/aws-apigatewayv2';
import { IVpc, VpcProps } from 'aws-cdk-lib/aws-ec2';
import { RuleProps } from 'aws-cdk-lib/aws-events';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import {
	EventSourceMappingProps,
	FunctionProps,
	StartingPosition,
} from 'aws-cdk-lib/aws-lambda';
import {
	DynamoEventSource,
	DynamoEventSourceProps,
} from 'aws-cdk-lib/aws-lambda-event-sources';
import { EventType, NotificationKeyFilter } from 'aws-cdk-lib/aws-s3';
import { LambdaDestination } from 'aws-cdk-lib/aws-s3-notifications';
import { TopicProps } from 'aws-cdk-lib/aws-sns';
import { LambdaSubscriptionProps } from 'aws-cdk-lib/aws-sns-subscriptions';
import { QueueProps } from 'aws-cdk-lib/aws-sqs';

import { CustomException } from '@incloodsolutions/toolkit/error';
import { generateISODate } from '@incloodsolutions/toolkit/utility';

import { IBaseStackProps } from '../../types';
import {
	BaseApiGatewayV2Construct,
	BaseApiGatewayWebSocketConstruct,
	BaseDynamoDBConstruct,
	BaseEventBridgeConstruct,
	BaseLambdaConstruct,
	BaseLambdaLayerConstruct,
	BaseS3Construct,
	BaseSnsConstruct,
	BaseSqsConstruct,
	BaseVpcConstruct,
	IBucketCdkConstructProps,
	IDynamoDbCdkConstructProps,
} from '../constructs';
import { debugLog } from '../debug-log';

/**
 * A Lambda function plus the triggers and permissions it needs, in one stack.
 *
 * Always creates a {@link BaseLambdaConstruct}. At least one entry in `stackOptions.triggers` must
 * have `isEnabled: true`, otherwise nothing could invoke the function and the stack throws. Each
 * enabled trigger adds the resource(s) wired to that function:
 * - `apiGatewayV2`: an HTTP API ({@link BaseApiGatewayV2Construct}) with the given routes plus a
 *   catch-all `/{proxy+}` route for any method. CORS allows all origins unless set.
 * - `apiGatewayWebSocket`: a WebSocket API ({@link BaseApiGatewayWebSocketConstruct}) whose
 *   `$connect`, `$disconnect`, `$default` and custom `routes` invoke the function. The stage is
 *   named after `stackOptions.stage` unless `webSocketStageOptions.stageName` is set.
 * - `eventBridge`: a rule that invokes the function, named after `stackName` unless a name is given.
 * - `sns`: a topic (`topicOptions`, named after `stackName` unless a name is given) the function is
 *   subscribed to, with optional `subscriptionOptions` (`filterPolicy`, `deadLetterQueue`). The
 *   function is also allowed to publish to it.
 * - `sqs`: a queue (`queueOptions`, named after `stackName` unless a name is given) the function consumes. The
 *   function is granted permission to receive and delete messages, and `eventSourceMappingOptions`
 *   tunes the mapping (`batchSize` and so on).
 * - `s3`: a new or existing bucket the function can read and write. Object events (`events`,
 *   default object created, narrowed by `filters`) invoke the function.
 * - `dynamodb`: a new or existing table the function can read and write. Its name is exposed as
 *   the `DYNAMODB_TABLE_NAME` environment variable. A new table with a stream also invokes the
 *   function (`eventSourceOptions` tunes the mapping).
 *
 * `stackOptions.security.vpc.isEnabled` creates a VPC (`options` takes `VpcProps`) and places the
 * function in it.
 * Layers published by another stack are attached with `stackOptions.lambdaOptions.extraLayers`
 * (`name` and `version`, resolved to an ARN in this stack's region and the deploying account).
 * `stackOptions.policies` adds IAM statements to the function's role.
 *
 * The region defaults to `us-east-1` and the account to `CDK_DEFAULT_ACCOUNT`, then to the
 * deploying account. Assets go to a `lambdas/<stage>/<ISO date>/` prefix unless a `synthesizer`
 * is passed, so the function's code location changes on every synth.
 */
export class BaseLambdaApiStack extends Stack {
	/**
	 * @param scope The CDK app.
	 * @param id Unique stack identifier.
	 * @param props Stack configuration: `stackName`, `env`, `tags`, `synthesizer` and
	 *`stackOptions` (`stage`, `enableDebug`, `lambdaOptions`, `triggers`, `security`, `policies`).
	 * @throws {CustomException} When no trigger is enabled, or an entry in `extraLayers` is missing its
	 *   `name` or `version`.
	 */
	constructor(
		scope: App,
		id: string,
		props: IBaseStackProps<{
			lambdaOptions?: Partial<FunctionProps> & {
				readonly extraLayers?: {
					name: string;
					version: number;
				}[];
			};
			triggers: {
				apiGatewayWebSocket?: {
					readonly isEnabled?: boolean;
					readonly webSocketApiOptions?: WebSocketApiProps;

					/** WebSocket stage configuration options */
					readonly webSocketStageOptions?: WebSocketStageProps;

					readonly routes?: {
						/**
						 * Route path for the WebSocket API
						 * - Custom route paths (e.g., "notifications")
						 */
						path: string;
						/**
						 * Optional route configuration for the WebSocket API
						 */
						options?: Partial<WebSocketRouteOptions>;
					}[];
				};
				apiGatewayV2?: {
					isEnabled?: boolean;
					httpProps?: HttpApiProps;
					routeOptions?: Partial<AddRoutesOptions>[];
				};
				sns?: {
					isEnabled?: boolean;
					topicOptions?: TopicProps;
					/** Subscription settings, such as `filterPolicy` or a `deadLetterQueue`. */
					subscriptionOptions?: LambdaSubscriptionProps;
				};
				sqs?: {
					isEnabled?: boolean;
					queueOptions?: QueueProps;
					/** Event source mapping settings, such as `batchSize` or `maxConcurrency`. */
					eventSourceMappingOptions?: Omit<
						EventSourceMappingProps,
						'eventSourceArn' | 'target'
					>;
				};
				s3?: {
					isEnabled?: boolean;
					options?: IBucketCdkConstructProps;
					/** Bucket events that invoke the function. Defaults to object created. */
					events?: EventType[];
					/** Optional key prefix/suffix filters for the events. */
					filters?: NotificationKeyFilter[];
				};
				dynamodb?: {
					isEnabled?: boolean;
					options?: IDynamoDbCdkConstructProps;
					/** Stream event source settings, used when the new table has a stream. */
					eventSourceOptions?: Partial<DynamoEventSourceProps>;
				};
				eventBridge?: {
					isEnabled?: boolean;
					options?: RuleProps;
				};
			};
			security?: {
				vpc?: {
					isEnabled?: boolean;
					options?: VpcProps;
				};
			};
			policies?: { principal: 'lambda'; policy: PolicyStatement }[];
		}> & { readonly stackName: string },
	) {
		let vpcInstance: IVpc = null;

		const region = props?.env?.region || 'us-east-1';
		const account =
			props?.env?.account ||
			process.env?.CDK_DEFAULT_ACCOUNT ||
			`${Aws.ACCOUNT_ID}`;
		const policies = props?.stackOptions?.policies || [];

		if (
			!Object.values(props?.stackOptions?.triggers || {}).some(
				(trigger) => trigger?.isEnabled,
			)
		) {
			throw new CustomException(
				'At least one trigger must be enabled in stackOptions.triggers (set isEnabled: true), otherwise nothing can invoke the function.',
			);
		}

		super(scope, id, {
			...props,
			env: { ...props?.env, region, account },
			tags: {
				...(props.tags || {}),
				stackName: props?.stackName,
			},
			synthesizer:
				props?.synthesizer ||
				new DefaultStackSynthesizer({
					bucketPrefix: `lambdas/${props.stackOptions?.stage}/${generateISODate()}/`,
				}),
		});

		debugLog(
			props?.stackOptions?.enableDebug,
			BaseLambdaApiStack.name,
			`Creating stack ${props.stackName} (${props.stackOptions?.stage})`,
			{
				region,
				account,
				enabledTriggers: Object.entries(props?.stackOptions?.triggers || {})
					.filter(([, trigger]) => trigger?.isEnabled)
					.map(([triggerName]) => triggerName),
				vpc: Boolean(props?.stackOptions?.security?.vpc?.isEnabled),
				policies: policies.length,
			},
		);
		const extraLayers = (
			props?.stackOptions?.lambdaOptions?.extraLayers || []
		).map((layer, layerIndex) => {
			if (!layer?.name || !layer?.version) {
				throw new CustomException(
					"Invalid layer options provided! Both layer 'name' and 'version' are required.",
				);
			}
			const { existingLayer } = new BaseLambdaLayerConstruct(
				this,
				`layer${layerIndex}`,
				{
					enableDebug: props?.stackOptions?.enableDebug,
					options: {
						fromExistingLayerArn: `arn:aws:lambda:${region}:${account}:layer:${layer?.name}:${layer?.version}`,
					},
				},
			);
			return existingLayer;
		});

		if (props?.stackOptions?.security?.vpc?.isEnabled) {
			const { vpc } = new BaseVpcConstruct(this, 'vpc', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: { vpcOptions: props?.stackOptions?.security?.vpc?.options },
			});
			vpcInstance = vpc;
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Lambda will run inside the new VPC',
			);
		}

		const { function: lambdaFunction } = new BaseLambdaConstruct(
			this,
			'lambda',
			{
				stage: props.stackOptions?.stage,
				stackName: props?.stackName,
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					lambdaOptions: {
						...(props?.stackOptions?.lambdaOptions || {}),
						...(vpcInstance ? { vpc: vpcInstance } : {}),
						layers: [
							...(props?.stackOptions?.lambdaOptions?.layers || []),
							...extraLayers,
						],
					},
				},
			},
		);

		if (props?.stackOptions?.triggers?.apiGatewayV2?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: HTTP API (catch-all /{proxy+} route included)',
			);
			new BaseApiGatewayV2Construct(this, 'apiGateway', {
				handlerFunctions: [lambdaFunction],
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					gatewayOptions: {
						...(props?.stackOptions?.triggers?.apiGatewayV2?.httpProps || {}),
						apiName:
							props?.stackOptions?.triggers?.apiGatewayV2?.httpProps?.apiName ||
							props.stackName,
						corsPreflight: {
							...(props?.stackOptions?.triggers?.apiGatewayV2?.httpProps
								?.corsPreflight || {}),
							allowOrigins: props?.stackOptions?.triggers?.apiGatewayV2
								?.httpProps?.corsPreflight?.allowOrigins || ['*'],
						},
					},
					routeOptions: [
						...(props?.stackOptions?.triggers?.apiGatewayV2?.routeOptions ||
							[]),
						{
							path: '/{proxy+}',
							methods: [HttpMethod.ANY],
						},
					],
				},
			});
		}

		if (props?.stackOptions?.triggers?.apiGatewayWebSocket?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: WebSocket API',
			);
			new BaseApiGatewayWebSocketConstruct(this, 'websocket', {
				stage: props?.stackOptions?.stage,
				stackName: props?.stackName,
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					targetFunction: lambdaFunction,
					...(props?.stackOptions?.triggers?.apiGatewayWebSocket || {}),
					routes:
						props?.stackOptions?.triggers?.apiGatewayWebSocket?.routes || [],
				},
			});
		}

		if (props?.stackOptions?.triggers?.eventBridge?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: EventBridge rule',
			);
			new BaseEventBridgeConstruct(this, 'eventBridge', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					targetFunctions: [lambdaFunction],
					eventBridgeOptions: {
						...(props?.stackOptions?.triggers?.eventBridge?.options || {}),
						ruleName:
							props?.stackOptions?.triggers?.eventBridge?.options?.ruleName ||
							props.stackName,
					},
				},
			});
		}

		if (props?.stackOptions?.triggers?.sns?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: SNS topic',
			);
			const topicOptions = props?.stackOptions?.triggers?.sns?.topicOptions;
			const subscriptionOptions =
				props?.stackOptions?.triggers?.sns?.subscriptionOptions;
			new BaseSnsConstruct(this, 'sns', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					targetFunctions: [lambdaFunction],
					subscriptionOptions,
					topicOptions: {
						...(topicOptions || {}),
						topicName: topicOptions?.topicName || props.stackName,
					},
				},
			});
		}

		if (props?.stackOptions?.triggers?.sqs?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: SQS queue',
			);
			new BaseSqsConstruct(this, 'sqs', {
				enableDebug: props?.stackOptions?.enableDebug,
				targetFunctions: [lambdaFunction],
				options: {
					eventSourceMappingOptions:
						props?.stackOptions?.triggers?.sqs?.eventSourceMappingOptions || {},
					queueOptions: {
						...(props?.stackOptions?.triggers?.sqs?.queueOptions || {}),
						queueName:
							props?.stackOptions?.triggers?.sqs?.queueOptions?.queueName ||
							props.stackName,
					},
				},
			});
		}

		if (props?.stackOptions?.triggers?.s3?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: S3 bucket and object notifications',
			);
			const { bucket, existingBucket } = new BaseS3Construct(this, 's3', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					...(props?.stackOptions?.triggers?.s3.options || {}),
				},
			});

			const targetBucket = bucket || existingBucket;
			targetBucket.grantReadWrite(lambdaFunction);

			// Also adds the lambda invoke permission, limited to this bucket and account.
			(
				props?.stackOptions?.triggers?.s3?.events || [EventType.OBJECT_CREATED]
			).forEach((eventType) => {
				targetBucket.addEventNotification(
					eventType,
					new LambdaDestination(lambdaFunction),
					...(props?.stackOptions?.triggers?.s3?.filters || []),
				);
			});
		}

		if (props?.stackOptions?.triggers?.dynamodb?.isEnabled) {
			debugLog(
				props?.stackOptions?.enableDebug,
				BaseLambdaApiStack.name,
				'Adding trigger: DynamoDB table',
			);
			const { table, existingTable } = new BaseDynamoDBConstruct(
				this,
				'dynamodb',
				{
					stage: props?.stackOptions?.stage,
					enableDebug: props?.stackOptions?.enableDebug,
					options: {
						...(props?.stackOptions?.triggers?.dynamodb?.options || {}),
					},
				},
			);

			const targetTable = table || existingTable;
			targetTable.grantReadWriteData(lambdaFunction);
			lambdaFunction.addEnvironment(
				'DYNAMODB_TABLE_NAME',
				targetTable.tableName,
			);

			if (table?.tableStreamArn) {
				lambdaFunction.addEventSource(
					new DynamoEventSource(table, {
						startingPosition: StartingPosition.LATEST,
						...(props?.stackOptions?.triggers?.dynamodb?.eventSourceOptions ||
							{}),
					}),
				);
			}
		}

		debugLog(
			props?.stackOptions?.enableDebug,
			BaseLambdaApiStack.name,
			`Attaching ${policies.length} custom policy statement(s) to the function role`,
		);
		policies.forEach((policy) => {
			if (policy.principal === 'lambda') {
				lambdaFunction.addToRolePolicy(policy.policy);
			}
		});

		debugLog(
			props?.stackOptions?.enableDebug,
			BaseLambdaApiStack.name,
			`Stack ${props.stackName} is ready`,
		);
	}
}
