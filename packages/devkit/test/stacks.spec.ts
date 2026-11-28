/**
 * `@incloodsolutions/devkit` stacks: each `Base*Stack` is instantiated in a throwaway CDK app and
 * its synthesised CloudFormation is asserted. Nothing is deployed and no AWS credentials are used.
 */

import { join } from 'node:path';

import { App, Duration } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { AttributeType, StreamViewType } from 'aws-cdk-lib/aws-dynamodb';
import { Schedule } from 'aws-cdk-lib/aws-events';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Code } from 'aws-cdk-lib/aws-lambda';
import { EventType } from 'aws-cdk-lib/aws-s3';
import { SubscriptionFilter } from 'aws-cdk-lib/aws-sns';
import { describe, expect, it, vi } from 'vitest';

import { BaseLambdaApiStack, BaseLambdaLayerStack } from '../src/index';

const ASSET_DIR = join(import.meta.dirname, 'fixtures', 'asset');
const ACCOUNT_ENV = { account: '123456789012', region: 'us-east-1' };

/** Lambda code is inline so no `dist/` folder is needed. */
const inlineCode = () => Code.fromInline('exports.handler = async () => {};');

function apiStack(
	stackOptions: Record<string, unknown> = {},
	props: Record<string, unknown> = {},
) {
	const app = new App();
	const stack = new BaseLambdaApiStack(app, 'ApiStack', {
		stackName: 'orders-api',
		env: ACCOUNT_ENV,
		stackOptions: {
			stage: 'staging',
			lambdaOptions: { code: inlineCode() },
			triggers: { apiGatewayV2: { isEnabled: true } },
			...stackOptions,
		},
		...props,
	} as never);
	return Template.fromStack(stack);
}

describe('BaseLambdaApiStack', () => {
	it('rejects a stack with no enabled trigger', () => {
		const message = /at least one trigger must be enabled/i;
		expect(() => apiStack({ triggers: {} })).toThrow(message);
		expect(() => apiStack({ triggers: undefined })).toThrow(message);
		expect(() =>
			apiStack({ triggers: { sns: { isEnabled: false }, sqs: {} } }),
		).toThrow(message);
	});

	it('creates only the Lambda function and the one enabled trigger', () => {
		const template = apiStack({ triggers: { sqs: { isEnabled: true } } });
		template.resourceCountIs('AWS::Lambda::Function', 1);
		template.resourceCountIs('AWS::SQS::Queue', 1);
		template.resourceCountIs('AWS::ApiGatewayV2::Api', 0);
		template.resourceCountIs('AWS::SNS::Topic', 0);
		template.resourceCountIs('AWS::Events::Rule', 0);
		template.resourceCountIs('AWS::S3::Bucket', 0);
		template.resourceCountIs('AWS::DynamoDB::Table', 0);
	});

	it('names the function after stackName and sets NODE_ENV from stage', () => {
		apiStack({ stage: 'production' }).hasResourceProperties(
			'AWS::Lambda::Function',
			{
				FunctionName: 'orders-api',
				Timeout: 30,
				Environment: { Variables: { NODE_ENV: 'production' } },
			},
		);
	});

	it('adds an HTTP API with a catch-all route when triggers.apiGatewayV2 is enabled', () => {
		const template = apiStack({
			triggers: {
				apiGatewayV2: { isEnabled: true, httpProps: { apiName: 'orders' } },
			},
		});
		template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
		template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
			RouteKey: 'ANY /{proxy+}',
		});
	});

	it('skips a trigger that is present but not enabled', () => {
		const template = apiStack({
			triggers: {
				apiGatewayV2: { isEnabled: true },
				sns: { isEnabled: false },
				sqs: {},
			},
		});
		template.resourceCountIs('AWS::SNS::Topic', 0);
		template.resourceCountIs('AWS::SQS::Queue', 0);
	});

	it('adds an SNS topic and an SQS queue named after the stack when those triggers are enabled', () => {
		const template = apiStack({
			triggers: { sns: { isEnabled: true }, sqs: { isEnabled: true } },
		});
		template.hasResourceProperties('AWS::SNS::Topic', {
			TopicName: 'orders-api',
		});
		template.hasResourceProperties('AWS::SQS::Queue', {
			QueueName: 'orders-api',
		});
	});

	it('applies SNS topic and subscription options and lets the function publish', () => {
		const template = apiStack({
			triggers: {
				sns: {
					isEnabled: true,
					topicOptions: { displayName: 'Orders' },
					subscriptionOptions: {
						filterPolicy: {
							kind: SubscriptionFilter.stringFilter({ allowlist: ['order'] }),
						},
					},
				},
			},
		});
		template.hasResourceProperties('AWS::SNS::Topic', {
			TopicName: 'orders-api',
			DisplayName: 'Orders',
		});
		template.hasResourceProperties('AWS::SNS::Subscription', {
			Protocol: 'lambda',
			FilterPolicy: { kind: ['order'] },
		});
		template.hasResourceProperties('AWS::IAM::Policy', {
			PolicyDocument: {
				Statement: Match.arrayWith([
					Match.objectLike({ Action: 'sns:Publish' }),
				]),
			},
		});
	});

	it('gives FIFO topics and queues a default name ending in .fifo', () => {
		const template = apiStack({
			triggers: {
				sns: { isEnabled: true, topicOptions: { fifo: true } },
				sqs: { isEnabled: true, queueOptions: { fifo: true } },
			},
		});
		template.hasResourceProperties('AWS::SNS::Topic', {
			TopicName: 'orders-api.fifo',
			FifoTopic: true,
		});
		template.hasResourceProperties('AWS::SQS::Queue', {
			QueueName: 'orders-api.fifo',
			FifoQueue: true,
		});
	});

	it('lets the function consume the SQS queue and applies eventSourceMappingOptions', () => {
		const template = apiStack({
			triggers: {
				sqs: { isEnabled: true, eventSourceMappingOptions: { batchSize: 5 } },
			},
		});
		template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
			BatchSize: 5,
		});
		template.hasResourceProperties('AWS::IAM::Policy', {
			PolicyDocument: {
				Statement: Match.arrayWith([
					Match.objectLike({
						Action: [
							'sqs:ReceiveMessage',
							'sqs:ChangeMessageVisibility',
							'sqs:GetQueueUrl',
							'sqs:DeleteMessage',
							'sqs:GetQueueAttributes',
						],
					}),
				]),
			},
		});
	});

	it('adds a WebSocket API with a stage named after the deployment stage by default', () => {
		const template = apiStack({
			triggers: { apiGatewayWebSocket: { isEnabled: true } },
		});
		template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
			Name: 'orders-api-ws',
			ProtocolType: 'WEBSOCKET',
		});
		template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
			StageName: 'staging',
			AutoDeploy: true,
		});
		template.hasResourceProperties('AWS::IAM::Policy', {
			PolicyDocument: {
				Statement: Match.arrayWith([
					Match.objectLike({ Action: 'execute-api:ManageConnections' }),
				]),
			},
		});
		const routeKeys = Object.values(
			template.findResources('AWS::ApiGatewayV2::Route'),
		).map((route) => route.Properties.RouteKey);
		expect(routeKeys.sort()).toEqual(['$connect', '$default', '$disconnect']);
	});

	it('honours a custom WebSocket stage name, autoDeploy and extra routes', () => {
		const template = apiStack({
			triggers: {
				apiGatewayWebSocket: {
					isEnabled: true,
					webSocketStageOptions: { stageName: 'live', autoDeploy: false },
					routes: [{ path: 'notifications' }],
				},
			},
		});
		template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
			StageName: 'live',
			AutoDeploy: false,
		});
		template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
			RouteKey: 'notifications',
		});
	});

	it('creates an S3 bucket the function can use, and invokes it on object created', () => {
		const template = apiStack({
			triggers: { s3: { isEnabled: true } },
		});
		template.resourceCountIs('AWS::S3::Bucket', 1);
		template.hasResourceProperties('Custom::S3BucketNotifications', {
			NotificationConfiguration: {
				LambdaFunctionConfigurations: [{ Events: ['s3:ObjectCreated:*'] }],
			},
		});
		template.hasResourceProperties('AWS::Lambda::Permission', {
			Principal: 's3.amazonaws.com',
			SourceAccount: '123456789012',
		});
	});

	it('supports an existing S3 bucket without creating one', () => {
		const template = apiStack({
			triggers: {
				s3: {
					isEnabled: true,
					options: { fromExistingBucketName: 'my-existing-bucket' },
					events: [EventType.OBJECT_REMOVED],
					filters: [{ prefix: 'uploads/' }],
				},
			},
		});
		template.resourceCountIs('AWS::S3::Bucket', 0);
		template.hasResourceProperties('Custom::S3BucketNotifications', {
			NotificationConfiguration: {
				LambdaFunctionConfigurations: [
					{
						Events: ['s3:ObjectRemoved:*'],
						Filter: {
							Key: {
								FilterRules: [{ Name: 'prefix', Value: 'uploads/' }],
							},
						},
					},
				],
			},
		});
	});

	it('creates a DynamoDB table, grants access and exposes its name to the function', () => {
		const template = apiStack({
			triggers: {
				dynamodb: {
					isEnabled: true,
					options: {
						tableOptions: {
							partitionKey: { name: 'pk', type: AttributeType.STRING },
						},
					},
				},
			},
		});
		template.resourceCountIs('AWS::DynamoDB::Table', 1);
		template.hasResourceProperties('AWS::Lambda::Function', {
			Environment: {
				Variables: { DYNAMODB_TABLE_NAME: Match.anyValue() },
			},
		});
		template.hasResourceProperties('AWS::IAM::Policy', {
			PolicyDocument: {
				Statement: Match.arrayWith([
					Match.objectLike({
						Action: Match.arrayWith(['dynamodb:PutItem']),
					}),
				]),
			},
		});
		template.resourceCountIs('AWS::Lambda::EventSourceMapping', 0);
	});

	it('invokes the function from the table stream when the new table has one', () => {
		const template = apiStack({
			triggers: {
				dynamodb: {
					isEnabled: true,
					options: {
						tableOptions: {
							partitionKey: { name: 'pk', type: AttributeType.STRING },
							stream: StreamViewType.NEW_AND_OLD_IMAGES,
						},
					},
				},
			},
		});
		template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
			StartingPosition: 'LATEST',
		});
	});

	it('supports an existing DynamoDB table by name', () => {
		const template = apiStack({
			triggers: {
				dynamodb: {
					isEnabled: true,
					options: { fromExistingTableName: 'existing-table' },
				},
			},
		});
		template.resourceCountIs('AWS::DynamoDB::Table', 0);
		template.hasResourceProperties('AWS::Lambda::Function', {
			Environment: {
				Variables: { DYNAMODB_TABLE_NAME: 'existing-table' },
			},
		});
	});

	it('places the function in a new VPC when security.vpc is enabled', () => {
		const template = apiStack({
			security: { vpc: { isEnabled: true, options: { maxAzs: 2 } } },
		});
		template.resourceCountIs('AWS::EC2::VPC', 1);
		template.hasResourceProperties('AWS::Lambda::Function', {
			VpcConfig: Match.objectLike({ SubnetIds: Match.anyValue() }),
		});
	});

	it('attaches an existing layer by name and version through extraLayers', () => {
		const template = apiStack({
			lambdaOptions: {
				code: inlineCode(),
				extraLayers: [{ name: 'shared-deps', version: 3 }],
			},
		});
		template.hasResourceProperties('AWS::Lambda::Function', {
			Layers: ['arn:aws:lambda:us-east-1:123456789012:layer:shared-deps:3'],
		});
	});

	it('supports several extraLayers without construct id collisions', () => {
		const template = apiStack({
			lambdaOptions: {
				code: inlineCode(),
				extraLayers: [
					{ name: 'a', version: 1 },
					{ name: 'b', version: 2 },
				],
			},
		});
		template.hasResourceProperties('AWS::Lambda::Function', {
			Layers: [
				'arn:aws:lambda:us-east-1:123456789012:layer:a:1',
				'arn:aws:lambda:us-east-1:123456789012:layer:b:2',
			],
		});
	});

	it('rejects an extra layer that has no version', () => {
		expect(() =>
			apiStack({
				lambdaOptions: {
					code: inlineCode(),
					extraLayers: [{ name: 'shared-deps' }],
				},
			}),
		).toThrow(/layer 'name' and 'version' are required/i);
	});

	it('adds lambda-principal policies to the function role, and works without any', () => {
		const template = apiStack({
			policies: [
				{
					principal: 'lambda',
					policy: new PolicyStatement({
						actions: ['dynamodb:GetItem'],
						resources: ['*'],
					}),
				},
			],
		});
		template.hasResourceProperties('AWS::IAM::Policy', {
			PolicyDocument: {
				Statement: [
					{ Action: 'dynamodb:GetItem', Effect: 'Allow', Resource: '*' },
				],
			},
		});
	});

	it('resolves the layer ARN account at deploy time when no account is known', () => {
		const previous = process.env.CDK_DEFAULT_ACCOUNT;
		delete process.env.CDK_DEFAULT_ACCOUNT;
		try {
			const app = new App();
			const stack = new BaseLambdaApiStack(app, 'NoAccount', {
				stackName: 'no-account',
				stackOptions: {
					stage: 'qa',
					triggers: { sqs: { isEnabled: true } },
					lambdaOptions: {
						code: inlineCode(),
						extraLayers: [{ name: 'shared-deps', version: 3 }],
					},
				},
			} as never);
			const serialized = JSON.stringify(
				Template.fromStack(stack).toJSON().Resources,
			);
			expect(serialized).toContain('AWS::AccountId');
			expect(serialized).not.toContain('undefined');
		} finally {
			if (previous !== undefined) process.env.CDK_DEFAULT_ACCOUNT = previous;
		}
	});

	it('defaults the region to us-east-1', () => {
		const app = new App();
		const stack = new BaseLambdaApiStack(app, 'NoRegion', {
			stackName: 'no-region',
			stackOptions: {
				stage: 'qa',
				lambdaOptions: { code: inlineCode() },
				triggers: { sqs: { isEnabled: true } },
			},
		} as never);
		expect(stack.region).toBe('us-east-1');
	});
});

describe('debug logging', () => {
	const allTriggers = {
		apiGatewayV2: { isEnabled: true },
		apiGatewayWebSocket: { isEnabled: true },
		sns: { isEnabled: true },
		sqs: { isEnabled: true },
		s3: { isEnabled: true },
		dynamodb: {
			isEnabled: true,
			options: {
				tableOptions: {
					partitionKey: { name: 'pk', type: AttributeType.STRING },
				},
			},
		},
		eventBridge: {
			isEnabled: true,
			options: { schedule: Schedule.rate(Duration.hours(1)) },
		},
	};

	function captureLogs(enableDebug: boolean | undefined) {
		const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		try {
			apiStack({ enableDebug, triggers: allTriggers });
			return spy.mock.calls.map((call) => call.join(' ')).join('\n');
		} finally {
			spy.mockRestore();
		}
	}

	it('prints nothing when enableDebug is off or not set', () => {
		expect(captureLogs(false)).toBe('');
		expect(captureLogs(undefined)).toBe('');
	});

	it('logs the stack and every construct it creates when enableDebug is on', () => {
		const output = captureLogs(true);
		for (const context of [
			'BaseLambdaApiStack',
			'BaseLambdaConstruct',
			'BaseCloudwatchLogGroupConstruct',
			'BaseApiGatewayV2Construct',
			'BaseApiGatewayWebSocketConstruct',
			'BaseSnsConstruct',
			'BaseSqsConstruct',
			'BaseS3Construct',
			'BaseDynamoDBConstruct',
			'BaseEventBridgeConstruct',
		]) {
			expect(output, context).toContain(`[${context}]`);
		}
		expect(output).toContain('Stack orders-api is ready');
	});
});

describe('BaseLambdaLayerStack', () => {
	it('publishes a named Lambda layer', () => {
		const app = new App();
		const stack = new BaseLambdaLayerStack(app, 'LayerStack', {
			stackName: 'shared-layer',
			env: ACCOUNT_ENV,
			stackOptions: {
				stage: 'production',
				layerOptions: {
					layerVersionName: 'shared-deps',
					code: Code.fromAsset(ASSET_DIR),
				},
			},
		} as never);
		const template = Template.fromStack(stack);
		template.resourceCountIs('AWS::Lambda::LayerVersion', 1);
		template.hasResourceProperties('AWS::Lambda::LayerVersion', {
			LayerName: 'shared-deps',
		});
	});
});
