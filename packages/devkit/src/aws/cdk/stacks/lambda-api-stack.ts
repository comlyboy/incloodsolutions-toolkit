import { App, Aws, DefaultStackSynthesizer, Stack } from 'aws-cdk-lib';
import {
	AddRoutesOptions,
	HttpApiProps,
	HttpMethod,
	WebSocketApiProps,
	WebSocketRouteOptions,
	WebSocketStageProps,
} from 'aws-cdk-lib/aws-apigatewayv2';
import { RuleProps } from 'aws-cdk-lib/aws-events';
import { PolicyStatement, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { FunctionProps } from 'aws-cdk-lib/aws-lambda';
import { TopicProps } from 'aws-cdk-lib/aws-sns';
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
import { IVpc, VpcProps } from 'aws-cdk-lib/aws-ec2';

/**
 * A Lambda function plus the triggers and permissions it needs, in one stack.
 *
 * Always creates a {@link BaseLambdaConstruct}. Each key present in
 * `stackOptions.triggersOptions` adds one more resource wired to that function:
 * - `apiGateway`: an HTTP API ({@link BaseApiGatewayV2Construct}) with the given routes plus a
 *   catch-all `/{proxy+}` route for any method. CORS allows all origins unless set.
 * - `eventBridge`, `sns`, `sqs`: a rule, topic or queue that invokes the function. Each is named
 *   after `stackName` unless a name is given.
 * - `s3`: a bucket the function can read and write, and that is allowed to invoke it.
 * - `dynamodb`: a table.
 *
 * Layers published by another stack are attached with `stackOptions.lambdaOptions.extraLayers`
 * (`name` and `version`, resolved to an ARN in this stack's account and region).
 * `stackOptions.policies` adds IAM statements to the function's role.
 *
 * The region defaults to `us-east-1` and the account to `CDK_DEFAULT_ACCOUNT`. Assets go to a
 * `functions/<stage>/<deploymentId>/` prefix (the id is `generateDateInNumber()`), one folder per deployment, unless a `synthesizer` is passed.
 */
export class BaseLambdaApiStack extends Stack {
	/**
	 * @param scope The CDK app.
	 * @param id Unique stack identifier.
	 * @param props Stack configuration: `stackName`, `env`, `tags`, `synthesizer` and
	 *   `stackOptions` (`stage`, `enableDebug`, `lambdaOptions`, `triggersOptions`, `policies`).
	 * @throws {CustomException} When an entry in `extraLayers` is missing its `name` or `version`.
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
					options?: TopicProps;
				}
				sqs?: {
					isEnabled?: boolean;
					options?: QueueProps;
				}
				s3?: {
					isEnabled?: boolean;
					options?: IBucketCdkConstructProps;
				}
				dynamodb?: {
					isEnabled?: boolean;
					options?: IDynamoDbCdkConstructProps;
				}
				eventBridge?: {
					isEnabled?: boolean;
					options?: RuleProps;
				}
			};
			security?: {
				vpc?: {
					isEnabled?: boolean;
					options?: VpcProps;
				}
			}
			policies?: { principal: 'lambda'; policy: PolicyStatement }[];
		}> & { readonly stackName: string; },
	) {
		let vpcInstance: IVpc = null;

		const region = props?.env?.region || 'us-east-1';
		const account = props?.env?.account || process.env?.CDK_DEFAULT_ACCOUNT || `${Aws.ACCOUNT_ID}`;
		const policies = props.stackOptions.policies || [];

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

			});
			vpcInstance = vpc;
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
						...props?.stackOptions?.lambdaOptions || {},
						layers: [
							...(props?.stackOptions?.lambdaOptions?.layers || []),
							...extraLayers,
						],
					},
				},
			},
		);

		if (
			props?.stackOptions?.triggers?.apiGatewayV2?.isEnabled) {
			new BaseApiGatewayV2Construct(this, 'apiGateway', {
				handlerFunctions: [lambdaFunction],
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					gatewayOptions: {
						...(props?.stackOptions?.triggers?.apiGatewayV2?.httpProps ||
							{}),
						apiName:
							props?.stackOptions?.triggers?.apiGatewayV2?.httpProps
								?.apiName || props.stackName,
						corsPreflight: {
							...(props?.stackOptions?.triggers?.apiGatewayV2?.httpProps
								?.corsPreflight || {}),
							allowOrigins: props?.stackOptions?.triggers?.apiGatewayV2?.httpProps
								?.corsPreflight?.allowOrigins || ['*'],
						},
					},
					routeOptions: [
						...(props?.stackOptions?.triggers?.apiGatewayV2?.routeOptions || []),
						{
							path: '/{proxy+}',
							methods: [HttpMethod.ANY],
						},
					],
				},
			});
		}

		if (props?.stackOptions?.triggers?.apiGatewayWebSocket?.isEnabled) {
			new BaseApiGatewayWebSocketConstruct(this, 'websocket', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					targetFunction: lambdaFunction,
					...props?.stackOptions?.triggers?.apiGatewayWebSocket || {},
					routes: props?.stackOptions?.triggers?.apiGatewayWebSocket.routes || []
				}
			})
		}

		if (props?.stackOptions?.triggers?.eventBridge?.isEnabled) {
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
			new BaseSnsConstruct(this, 'sns', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					targetFunctions: [lambdaFunction],
					topicOptions: {
						...(props?.stackOptions?.triggers?.sns.options || {}),
						topicName:
							props?.stackOptions?.triggers?.sns?.options?.topicName ||
							props.stackName,
					},
				},
			});
		}

		if (props?.stackOptions?.triggers?.sqs?.isEnabled) {
			new BaseSqsConstruct(this, 'sqs', {
				enableDebug: props?.stackOptions?.enableDebug,
				targetFunctions: [lambdaFunction],
				options: {
					eventSourceMappingOptions: {},
					queueOptions: {
						...(props?.stackOptions?.triggers?.sqs?.options || {}),
						queueName:
							props?.stackOptions?.triggers?.sqs?.options?.queueName ||
							props.stackName,
					},
				},
			});
		}

		if (props?.stackOptions?.triggers?.s3?.isEnabled) {
			const { bucket, existingBucket } = new BaseS3Construct(this, 's3', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					...(props?.stackOptions?.triggers?.s3.options || {}),
				},
			});

			if (bucket) {
				bucket.grantReadWrite(lambdaFunction);
			} else {
				existingBucket.grantReadWrite(lambdaFunction);
			}

			lambdaFunction.addPermission('allowS3Invoke', {
				principal: new ServicePrincipal('s3.amazonaws.com'),
				sourceArn: bucket.bucketArn,
				// sourceAccount: Stack.of(this).account,
			});
		}

		if (props?.stackOptions?.triggers?.dynamodb?.isEnabled) {
			new BaseDynamoDBConstruct(this, 'dynamodb', {
				enableDebug: props?.stackOptions?.enableDebug,
				options: {
					...(props?.stackOptions?.triggers?.dynamodb?.options || {}),
				},
			});
		}

		policies.forEach((policy) => {
			if (policy.principal === 'lambda') {
				lambdaFunction.addToRolePolicy(policy.policy);
			}
		});

	}
}
