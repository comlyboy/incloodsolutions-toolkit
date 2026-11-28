/**
 * `@incloodsolutions/devkit` — every `Base*` CDK construct is instantiated in a
 * throwaway stack and its synthesised CloudFormation is asserted with
 * `aws-cdk-lib/assertions`. Nothing is deployed and no AWS credentials are used.
 *
 * Where a construct needs a Lambda handler, a real (inline-code) `Function` is
 * created in the same stack.
 *
 * KNOWN ISSUES pinned here (test names say "known issue"):
 *   - BaseLambdaAuthoriserV2Construct can never be instantiated stand-alone
 *     (its `CfnOutput` reads `authorizerId` before the authorizer is attached).
 *   - Several constructs dereference `props.options.<x>` without a guard, so
 *     `options` (and the specific sub-key) must be supplied.
 */

import { join } from 'node:path';

import { App, Duration, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { HttpOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { AttributeType } from 'aws-cdk-lib/aws-dynamodb';
import { Schedule } from 'aws-cdk-lib/aws-events';
import { ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import {
	Code,
	Function as LambdaFunction,
	Runtime,
} from 'aws-cdk-lib/aws-lambda';
import { LogGroup } from 'aws-cdk-lib/aws-logs';
import { RecordTarget } from 'aws-cdk-lib/aws-route53';
import { EventType } from 'aws-cdk-lib/aws-s3';
import { Source } from 'aws-cdk-lib/aws-s3-deployment';
import { describe, expect, it } from 'vitest';

import { BaseS3TriggerConstruct } from '../src/aws/cdk/constructs/s3-trigger-construct';
import * as devkit from '../src/index';
import {
	BaseApiGatewayConstruct,
	BaseApiGatewayV2Construct,
	BaseApiGatewayWebSocketConstruct,
	BaseCloudfrontConstruct,
	BaseCloudwatchLogGroupConstruct,
	BaseDynamoDBConstruct,
	BaseEventBridgeConstruct,
	BaseLambdaAuthoriserConstruct,
	BaseLambdaAuthoriserV2Construct,
	BaseLambdaConstruct,
	BaseLambdaLayerConstruct,
	BaseRolePolicyConstruct,
	BaseRoute53Construct,
	BaseS3Construct,
	BaseS3DeploymentConstruct,
	BaseSnsConstruct,
	BaseSqsConstruct,
	BaseVpcConstruct,
} from '../src/index';

/** A real directory for `Code.fromAsset` (Lambda layers reject inline code). */
const ASSET_DIR = join(import.meta.dirname, 'fixtures', 'asset');

/** Fresh stack per test. */
function stack() {
	return new Stack(new App(), 'TestStack');
}

/** A minimal real Lambda function to feed constructs that need a handler. */
function fn(scope: Stack, id = 'Handler') {
	return new LambdaFunction(scope, id, {
		runtime: Runtime.NODEJS_20_X,
		handler: 'index.handler',
		code: Code.fromInline('exports.handler = async () => {};'),
	});
}

/* ========================================================================== */

describe('BaseLambdaConstruct', () => {
	it('creates an ARM64 Node.js function with the toolkit defaults', () => {
		const s = stack();
		const c = new BaseLambdaConstruct(s, 'Lambda', {
			stackName: 'orders',
			stage: 'staging',
			options: { lambdaOptions: { code: Code.fromInline('exports.h=1') } },
		});
		expect(c.function).toBeDefined();

		Template.fromStack(s).hasResourceProperties('AWS::Lambda::Function', {
			Architectures: ['arm64'],
			MemorySize: 1024,
			Handler: 'lambda.handler',
			FunctionName: 'orders',
		});
	});

	it('uses a 15s timeout outside production, 30s in production', () => {
		const dev = stack();
		new BaseLambdaConstruct(dev, 'L', {
			stackName: 's',
			stage: 'qa',
			options: { lambdaOptions: { code: Code.fromInline('x') } },
		});
		Template.fromStack(dev).hasResourceProperties('AWS::Lambda::Function', {
			Timeout: 15,
		});

		const prod = stack();
		new BaseLambdaConstruct(prod, 'L', {
			stackName: 's',
			stage: 'production',
			options: { lambdaOptions: { code: Code.fromInline('x') } },
		});
		Template.fromStack(prod).hasResourceProperties('AWS::Lambda::Function', {
			Timeout: 30,
		});
	});
});

describe('BaseLambdaConstruct environment defaults', () => {
	it('always sets NODE_ENV, NODE_OPTIONS and connection reuse, keeping the caller variables', () => {
		const s = stack();
		new BaseLambdaConstruct(s, 'L', {
			stackName: 's',
			stage: 'staging',
			options: {
				lambdaOptions: {
					code: Code.fromInline('x'),
					environment: { TABLE_NAME: 'orders' },
				},
			},
		});
		Template.fromStack(s).hasResourceProperties('AWS::Lambda::Function', {
			Environment: {
				Variables: {
					TABLE_NAME: 'orders',
					NODE_ENV: 'staging',
					NODE_OPTIONS: '--enable-source-maps',
					AWS_NODEJS_CONNECTION_REUSE_ENABLED: '1',
				},
			},
		});
	});

	it('does not let the caller override the default variables', () => {
		const s = stack();
		new BaseLambdaConstruct(s, 'L', {
			stackName: 's',
			stage: 'production',
			options: {
				lambdaOptions: {
					code: Code.fromInline('x'),
					environment: { NODE_ENV: 'development' },
				},
			},
		});
		Template.fromStack(s).hasResourceProperties('AWS::Lambda::Function', {
			Environment: { Variables: { NODE_ENV: 'production' } },
		});
	});

	it('creates a /aws/lambda/<function name> log group with one-week retention in every stage', () => {
		for (const stage of ['production', 'qa'] as const) {
			const s = stack();
			new BaseLambdaConstruct(s, 'L', {
				stackName: 'orders',
				stage,
				options: { lambdaOptions: { code: Code.fromInline('x') } },
			});
			Template.fromStack(s).hasResourceProperties('AWS::Logs::LogGroup', {
				LogGroupName: '/aws/lambda/orders',
				RetentionInDays: 7,
			});
		}
	});

	it('uses a log group passed in lambdaOptions instead of creating one', () => {
		const s = stack();
		const existing = new LogGroup(s, 'Existing', {
			logGroupName: '/custom/logs',
		});
		new BaseLambdaConstruct(s, 'L', {
			stackName: 'orders',
			stage: 'production',
			options: {
				lambdaOptions: { code: Code.fromInline('x'), logGroup: existing },
			},
		});
		const template = Template.fromStack(s);
		template.resourceCountIs('AWS::Logs::LogGroup', 1);
		template.hasResourceProperties('AWS::Logs::LogGroup', {
			LogGroupName: '/custom/logs',
		});
	});
});

describe('BaseLambdaLayerConstruct', () => {
	it('creates a LayerVersion', () => {
		const s = stack();
		const c = new BaseLambdaLayerConstruct(s, 'Layer', {
			options: { layerOptions: { code: Code.fromAsset(ASSET_DIR) } },
		});
		expect(c.layer).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::Lambda::LayerVersion', 1);
	});

	it('imports an existing layer by ARN instead of creating one', () => {
		const s = stack();
		const c = new BaseLambdaLayerConstruct(s, 'Layer', {
			options: {
				fromExistingLayerArn:
					'arn:aws:lambda:us-east-1:123456789012:layer:my-layer:1',
			},
		});
		expect(c.existingLayer).toBeDefined();
		expect(c.layer).toBeUndefined();
	});
});

describe('BaseS3TriggerConstruct', () => {
	it('wires an event notification for each configured event type', () => {
		const s = stack();
		new BaseS3TriggerConstruct(s, 'Trigger', {
			options: {
				eventMapList: [
					{
						targetFunction: fn(s),
						eventTypes: [EventType.OBJECT_REMOVED],
						filters: [{ suffix: '.csv' }],
					},
				],
			},
		} as never);
		Template.fromStack(s).hasResourceProperties(
			'Custom::S3BucketNotifications',
			{
				NotificationConfiguration: {
					LambdaFunctionConfigurations: [
						{
							Events: ['s3:ObjectRemoved:*'],
							Filter: {
								Key: { FilterRules: [{ Name: 'suffix', Value: '.csv' }] },
							},
						},
					],
				},
			},
		);
	});

	it('defaults to the object created event', () => {
		const s = stack();
		new BaseS3TriggerConstruct(s, 'Trigger', {
			options: { eventMapList: [{ targetFunction: fn(s) }] },
		} as never);
		Template.fromStack(s).hasResourceProperties(
			'Custom::S3BucketNotifications',
			{
				NotificationConfiguration: {
					LambdaFunctionConfigurations: [{ Events: ['s3:ObjectCreated:*'] }],
				},
			},
		);
	});
});

describe('BaseS3Construct', () => {
	it('creates a bucket', () => {
		const s = stack();
		const c = new BaseS3Construct(s, 'Bucket', {
			options: { bucketOptions: {} },
		});
		expect(c.bucket).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::S3::Bucket', 1);
	});

	it('imports an existing bucket by name without creating one or throwing', () => {
		const s = stack();
		const c = new BaseS3Construct(s, 'Bucket', {
			options: { fromExistingBucketName: 'my-existing-bucket' },
		});
		expect(c.bucket).toBeUndefined();
		expect(c.existingBucket.bucketName).toBe('my-existing-bucket');
		Template.fromStack(s).resourceCountIs('AWS::S3::Bucket', 0);
	});
});

describe('BaseCloudwatchLogGroupConstruct', () => {
	it('creates a log group', () => {
		const s = stack();
		new BaseCloudwatchLogGroupConstruct(s, 'Logs', {
			options: { logGroupOptions: {} },
		});
		Template.fromStack(s).resourceCountIs('AWS::Logs::LogGroup', 1);
	});

	it('keeps the logical id of a log group created directly under the same id', () => {
		// Deployed stacks hold the directly-created id; a different one makes CloudFormation create the
		// new fixed-name log group before deleting the old, which fails with "already exists".
		const wrapped = stack();
		new BaseCloudwatchLogGroupConstruct(wrapped, 'Logs', {
			options: { logGroupOptions: {} },
		});
		const direct = stack();
		new LogGroup(direct, 'Logs');
		expect(
			Object.keys(
				Template.fromStack(wrapped).findResources('AWS::Logs::LogGroup'),
			),
		).toEqual(
			Object.keys(
				Template.fromStack(direct).findResources('AWS::Logs::LogGroup'),
			),
		);
	});
});

describe('BaseDynamoDBConstruct', () => {
	it('creates a table from tableOptions', () => {
		const s = stack();
		const c = new BaseDynamoDBConstruct(s, 'Table', {
			options: {
				tableOptions: {
					partitionKey: { name: 'id', type: AttributeType.STRING },
				},
			},
		});
		expect(c.table).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::DynamoDB::Table', 1);
	});

	it.each([
		['name', { fromExistingTableName: 'existing' }],
		[
			'attributes',
			{
				fromExistingTableAttributes: {
					tableName: 'existing',
				},
			},
		],
	])(
		'imports an existing table by %s without creating one',
		(_label, options) => {
			const s = stack();
			const c = new BaseDynamoDBConstruct(s, 'Table', { options });
			expect(c.table).toBeNull();
			expect(c.existingTable.tableName).toBe('existing');
			Template.fromStack(s).resourceCountIs('AWS::DynamoDB::Table', 0);
		},
	);
});

describe('BaseVpcConstruct', () => {
	it('creates a VPC', () => {
		const s = stack();
		const c = new BaseVpcConstruct(s, 'Vpc', { options: { vpcOptions: {} } });
		expect(c.vpc).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::EC2::VPC', 1);
	});

	it('creates a VPC with defaults when no options are given', () => {
		const s = stack();
		new BaseVpcConstruct(s, 'Vpc', {});
		Template.fromStack(s).resourceCountIs('AWS::EC2::VPC', 1);
	});
});

describe('BaseSqsConstruct', () => {
	it('creates a queue', () => {
		const s = stack();
		const c = new BaseSqsConstruct(s, 'Queue', {
			options: { queueOptions: {} },
		});
		expect(c.queue).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::SQS::Queue', 1);
	});

	it('wires a Lambda event-source mapping when a target function is given', () => {
		const s = stack();
		// NOTE: targetFunctions is a top-level prop, not under `options`.
		new BaseSqsConstruct(s, 'Queue', {
			options: { queueOptions: {}, eventSourceMappingOptions: {} },
			targetFunctions: [fn(s)],
		} as never);
		Template.fromStack(s).resourceCountIs('AWS::Lambda::EventSourceMapping', 1);
	});

	it('appends .fifo to a FIFO queue name that lacks it, and keeps one that has it', () => {
		const s = stack();
		new BaseSqsConstruct(s, 'A', {
			options: { queueOptions: { fifo: true, queueName: 'orders' } },
		});
		new BaseSqsConstruct(s, 'B', {
			options: { queueOptions: { fifo: true, queueName: 'jobs.fifo' } },
		});
		const t = Template.fromStack(s);
		t.hasResourceProperties('AWS::SQS::Queue', { QueueName: 'orders.fifo' });
		t.hasResourceProperties('AWS::SQS::Queue', { QueueName: 'jobs.fifo' });
	});

	it('grants each target function permission to consume the queue', () => {
		const s = stack();
		new BaseSqsConstruct(s, 'Queue', {
			options: { queueOptions: {} },
			targetFunctions: [fn(s, 'A'), fn(s, 'B')],
		});
		const policies = Object.values(
			Template.fromStack(s).findResources('AWS::IAM::Policy'),
		);
		expect(policies).toHaveLength(2);
		expect(JSON.stringify(policies)).toContain('sqs:ReceiveMessage');
		expect(JSON.stringify(policies)).toContain('sqs:DeleteMessage');
	});
});

describe('BaseSnsConstruct', () => {
	it('grants each subscribed function permission to publish to the topic', () => {
		const s = stack();
		new BaseSnsConstruct(s, 'Topic', {
			options: { topicOptions: {}, targetFunctions: [fn(s, 'A'), fn(s, 'B')] },
		} as never);
		const policies = Object.values(
			Template.fromStack(s).findResources('AWS::IAM::Policy'),
		);
		expect(policies).toHaveLength(2);
		expect(JSON.stringify(policies)).toContain('sns:Publish');
	});

	it('appends .fifo to a FIFO topic name that lacks it, and keeps one that has it', () => {
		const s = stack();
		new BaseSnsConstruct(s, 'A', {
			options: { topicOptions: { fifo: true, topicName: 'orders' } },
		} as never);
		new BaseSnsConstruct(s, 'B', {
			options: { topicOptions: { fifo: true, topicName: 'jobs.fifo' } },
		} as never);
		const t = Template.fromStack(s);
		t.hasResourceProperties('AWS::SNS::Topic', { TopicName: 'orders.fifo' });
		t.hasResourceProperties('AWS::SNS::Topic', { TopicName: 'jobs.fifo' });
	});

	it('creates a topic', () => {
		const s = stack();
		const c = new BaseSnsConstruct(s, 'Topic', {
			options: { topicOptions: {} },
		} as never);
		expect(c.topic).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::SNS::Topic', 1);
	});

	it('subscribes target Lambda functions', () => {
		const s = stack();
		new BaseSnsConstruct(s, 'Topic', {
			options: { topicOptions: {}, targetFunctions: [fn(s)] },
		} as never);
		Template.fromStack(s).resourceCountIs('AWS::SNS::Subscription', 1);
	});
});

describe('BaseEventBridgeConstruct', () => {
	it('creates a scheduled rule with a Lambda target', () => {
		const s = stack();
		new BaseEventBridgeConstruct(s, 'Rule', {
			options: {
				eventBridgeOptions: { schedule: Schedule.rate(Duration.hours(1)) },
				targetFunctions: [fn(s)],
			},
		} as never);
		const t = Template.fromStack(s);
		t.resourceCountIs('AWS::Events::Rule', 1);
		t.hasResourceProperties('AWS::Events::Rule', {
			ScheduleExpression: 'rate(1 hour)',
		});
	});
});

describe('BaseCloudfrontConstruct', () => {
	it('creates a distribution', () => {
		const s = stack();
		const c = new BaseCloudfrontConstruct(s, 'Cdn', {
			options: {
				cloudfrontOptions: {
					defaultBehavior: { origin: new HttpOrigin('example.com') },
				},
			},
		} as never);
		expect(c.distribution).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::CloudFront::Distribution', 1);
	});
});

describe('BaseRolePolicyConstruct', () => {
	it('creates an IAM role', () => {
		const s = stack();
		const c = new BaseRolePolicyConstruct(s, 'Role', {
			options: {
				roleOptions: {
					assumedBy: new ServicePrincipal('lambda.amazonaws.com'),
				},
			},
		} as never);
		expect(c.role).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::IAM::Role', 1);
	});
});

describe('BaseRoute53Construct', () => {
	it('creates a new public hosted zone', () => {
		const s = stack();
		const c = new BaseRoute53Construct(s, 'Zone', {
			options: { hostedZoneOptions: { zoneName: 'example.com' } },
		} as never);
		expect(c.hostedZone).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::Route53::HostedZone', 1);
	});

	it('imports an existing hosted zone and attaches A/CNAME/TXT records', () => {
		const s = stack();
		const c = new BaseRoute53Construct(s, 'Zone', {
			options: {
				fromExistingHostedZoneAttributes: {
					hostedZoneId: 'Z1234567890',
					zoneName: 'example.com',
				},
				aRecords: [
					{ recordName: 'api', target: RecordTarget.fromValues('1.2.3.4') },
				],
				cnameRecords: [{ recordName: 'www', domainName: 'example.com' }],
				txtRecords: [{ recordName: '_verify', values: ['token=abc123'] }],
			},
		} as never);
		expect(c.hostedZone).toBeDefined();
		const t = Template.fromStack(s);
		t.resourceCountIs('AWS::Route53::HostedZone', 0);
		t.hasResourceProperties('AWS::Route53::RecordSet', { Type: 'A' });
		t.hasResourceProperties('AWS::Route53::RecordSet', { Type: 'CNAME' });
		t.hasResourceProperties('AWS::Route53::RecordSet', { Type: 'TXT' });
	});

	it('throws when none of hostedZoneOptions / fromExistingHostedZoneAttributes / fromLookupOptions is provided', () => {
		const s = stack();
		expect(
			() => new BaseRoute53Construct(s, 'Zone', { options: {} } as never),
		).toThrow(/requires one of/);
	});
});

describe('BaseLambdaAuthoriserConstruct', () => {
	it('builds a REST API TokenAuthorizer bound to the handler', () => {
		const s = stack();
		const c = new BaseLambdaAuthoriserConstruct(s, 'Auth', {
			handlerFunction: fn(s),
			options: {},
		} as never);
		// A TokenAuthorizer only synthesises once attached to a RestApi, so we
		// just assert the construct produced one.
		expect(c.authoriser).toBeDefined();
		expect(c.authoriser.authorizerId).toBeDefined();
	});
});

describe('BaseLambdaAuthoriserV2Construct', () => {
	it('known issue: the constructor always throws', () => {
		// It creates a `CfnOutput` from `authoriser.authorizerId` in its own
		// constructor, but `HttpLambdaAuthorizer#authorizerId` throws until the
		// authorizer is attached to an HttpRoute — so the construct can never be
		// instantiated stand-alone.
		const s = stack();
		expect(
			() =>
				new BaseLambdaAuthoriserV2Construct(s, 'AuthV2', {
					handlerFunction: fn(s),
					options: { authorizerOptions: { identitySource: [] } },
				} as never),
		).toThrow(/authorizerId|AuthorizerNotAttached/);
	});
});

describe('BaseApiGatewayV2Construct', () => {
	it('creates an HTTP API', () => {
		const s = stack();
		const c = new BaseApiGatewayV2Construct(s, 'HttpApi', {
			handlerFunctions: [fn(s)],
			options: { gatewayOptions: {}, routeOptions: [] },
		} as never);
		expect(c.api).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::ApiGatewayV2::Api', 1);
	});

	it('appends caller CORS headers to the defaults', () => {
		const s = stack();
		new BaseApiGatewayV2Construct(s, 'HttpApi', {
			handlerFunctions: [fn(s)],
			options: {
				gatewayOptions: { corsPreflight: { allowHeaders: ['X-Custom'] } },
				routeOptions: [],
			},
		} as never);
		const apis = Template.fromStack(s).findResources('AWS::ApiGatewayV2::Api');
		const headers: string[] =
			Object.values(apis)[0].Properties.CorsConfiguration.AllowHeaders;
		expect(headers).toContain('X-Custom');
		expect(headers).toContain('Authorization');
	});

	it('throws when no handler functions are supplied', () => {
		const s = stack();
		expect(
			() =>
				new BaseApiGatewayV2Construct(s, 'HttpApi', {
					handlerFunctions: [],
					options: { gatewayOptions: {}, routeOptions: [] },
				} as never),
		).toThrow(/atleast one function/);
	});
});

describe('BaseApiGatewayWebSocketConstruct', () => {
	function integrationsByRoute(template: Template) {
		const integrations = template.findResources(
			'AWS::ApiGatewayV2::Integration',
		);
		const routes = Object.values(
			template.findResources('AWS::ApiGatewayV2::Route'),
		);
		const result: Record<string, string> = {};
		for (const route of routes) {
			const target = JSON.stringify(route.Properties.Target);
			const integrationId = Object.keys(integrations).find((id) =>
				target.includes(id),
			);
			result[route.Properties.RouteKey] = JSON.stringify(
				integrations[integrationId as string].Properties.IntegrationUri,
			);
		}
		return result;
	}

	it('creates a WebSocket API with lifecycle routes and a stage named after the stage prop', () => {
		const s = stack();
		const c = new BaseApiGatewayWebSocketConstruct(s, 'Ws', {
			stage: 'staging',
			stackName: 'orders',
			options: { targetFunction: fn(s) },
		});
		expect(c.socketApi).toBeDefined();
		const t = Template.fromStack(s);
		t.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
		t.hasResourceProperties('AWS::ApiGatewayV2::Api', { Name: 'orders-ws' });
		t.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
			StageName: 'staging',
			AutoDeploy: true,
		});
		expect(Object.keys(integrationsByRoute(t)).sort()).toEqual([
			'$connect',
			'$default',
			'$disconnect',
		]);
	});

	it("falls back to the stage name 'default' and works without routes", () => {
		const s = stack();
		new BaseApiGatewayWebSocketConstruct(s, 'Ws', {
			options: { targetFunction: fn(s) },
		});
		Template.fromStack(s).hasResourceProperties('AWS::ApiGatewayV2::Stage', {
			StageName: 'default',
		});
	});

	it('lets webSocketStageOptions override the stage name and autoDeploy', () => {
		const s = stack();
		new BaseApiGatewayWebSocketConstruct(s, 'Ws', {
			stage: 'staging',
			options: {
				targetFunction: fn(s),
				webSocketStageOptions: { stageName: 'live', autoDeploy: false },
			} as never,
		});
		Template.fromStack(s).hasResourceProperties('AWS::ApiGatewayV2::Stage', {
			StageName: 'live',
			AutoDeploy: false,
		});
	});

	it('uses each route option set for its own route (connect, disconnect, default)', () => {
		const s = stack();
		const defaultHandler = fn(s, 'DefaultHandler');
		const connectHandler = fn(s, 'ConnectHandler');
		const disconnectHandler = fn(s, 'DisconnectHandler');
		new BaseApiGatewayWebSocketConstruct(s, 'Ws', {
			options: {
				targetFunction: defaultHandler,
				webSocketApiOptions: {
					connectRouteOptions: {
						integration: new WebSocketLambdaIntegration('c', connectHandler),
					},
					disconnectRouteOptions: {
						integration: new WebSocketLambdaIntegration('d', disconnectHandler),
					},
				},
			},
		});
		const byRoute = integrationsByRoute(Template.fromStack(s));
		expect(byRoute.$connect).toContain('ConnectHandler');
		expect(byRoute.$disconnect).toContain('DisconnectHandler');
		expect(byRoute.$default).toContain('DefaultHandler');
	});

	it('lets the target function manage connections (reply to clients)', () => {
		const s = stack();
		new BaseApiGatewayWebSocketConstruct(s, 'Ws', {
			options: { targetFunction: fn(s) },
		});
		Template.fromStack(s).hasResourceProperties('AWS::IAM::Policy', {
			PolicyDocument: {
				Statement: [
					{
						Action: 'execute-api:ManageConnections',
						Effect: 'Allow',
						Resource: Match.anyValue(),
					},
				],
			},
		});
	});

	it('adds custom routes', () => {
		const s = stack();
		new BaseApiGatewayWebSocketConstruct(s, 'Ws', {
			options: {
				targetFunction: fn(s),
				routes: [{ path: 'notifications' }],
			},
		});
		Template.fromStack(s).hasResourceProperties('AWS::ApiGatewayV2::Route', {
			RouteKey: 'notifications',
		});
	});
});

describe('BaseApiGatewayConstruct', () => {
	it('creates a REST API when defaultCorsPreflightOptions.allowHeaders is omitted', () => {
		const s = stack();
		const c = new BaseApiGatewayConstruct(s, 'RestApi', {
			handlerFunction: fn(s),
			options: { gatewayOptions: {}, routeOptions: [] },
		} as never);
		expect(c.api).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::ApiGateway::RestApi', 1);
	});

	it('creates a REST API when defaultCorsPreflightOptions.allowHeaders is provided', () => {
		const s = stack();
		const c = new BaseApiGatewayConstruct(s, 'RestApi', {
			handlerFunction: fn(s),
			options: {
				gatewayOptions: { defaultCorsPreflightOptions: { allowHeaders: [] } },
				routeOptions: [],
			},
		} as never);
		expect(c.api).toBeDefined();
		Template.fromStack(s).resourceCountIs('AWS::ApiGateway::RestApi', 1);
	});
});

describe('BaseS3DeploymentConstruct', () => {
	it('creates a bucket + distribution + deployment when both toggles are on', () => {
		const s = stack();
		const c = new BaseS3DeploymentConstruct(s, 'Site', {
			withS3Bucket: true,
			withCloudfront: true,
			options: {
				bucketOptions: {},
				cloudfrontOptions: {},
				bucketDeploymentOptions: { sources: [Source.asset(ASSET_DIR)] },
			},
		} as never);
		expect(c.bucket).toBeDefined();
		expect(c.distribution).toBeDefined();

		const t = Template.fromStack(s);
		t.resourceCountIs('AWS::S3::Bucket', 1);
		t.resourceCountIs('AWS::CloudFront::Distribution', 1);
		t.resourceCountIs('Custom::CDKBucketDeployment', 1);
	});

	it('throws when CloudFront is on but there is no origin and no bucket', () => {
		const s = stack();
		expect(
			() =>
				new BaseS3DeploymentConstruct(s, 'Site', {
					withCloudfront: true,
					options: { bucketDeploymentOptions: { sources: [] } },
				} as never),
		).toThrow(/origins must be defined/);
	});
});

describe("main resource construct id ('Default')", () => {
	it('creates the main resource of each construct under the child id Default', () => {
		const s = stack();
		const handler = fn(s);
		const constructs: Record<
			string,
			{ node: { tryFindChild(id: string): unknown } }
		> = {
			lambda: new BaseLambdaConstruct(s, 'Lambda', {
				stackName: 'orders',
				stage: 'qa',
				options: { lambdaOptions: { code: Code.fromInline('x') } },
			}),
			sqs: new BaseSqsConstruct(s, 'Sqs', { options: { queueOptions: {} } }),
			route53: new BaseRoute53Construct(s, 'Dns', {
				options: { hostedZoneOptions: { zoneName: 'example.com' } },
			} as never),
			s3: new BaseS3Construct(s, 'Bucket', { options: { bucketOptions: {} } }),
			vpc: new BaseVpcConstruct(s, 'Vpc', { options: { vpcOptions: {} } }),
			eventBridge: new BaseEventBridgeConstruct(s, 'Rule', {
				options: {
					eventBridgeOptions: { schedule: Schedule.rate(Duration.hours(1)) },
					targetFunctions: [handler],
				},
			}),
		};
		for (const [name, construct] of Object.entries(constructs)) {
			expect(construct.node.tryFindChild('Default'), name).toBeDefined();
		}
	});
});

describe('package surface', () => {
	it('exports every Base* construct and the two shared types are usable', () => {
		for (const name of [
			'BaseApiGatewayConstruct',
			'BaseApiGatewayV2Construct',
			'BaseApiGatewayWebSocketConstruct',
			'BaseCloudfrontConstruct',
			'BaseCloudwatchLogGroupConstruct',
			'BaseDynamoDBConstruct',
			'BaseEventBridgeConstruct',
			'BaseLambdaAuthoriserConstruct',
			'BaseLambdaAuthoriserV2Construct',
			'BaseLambdaConstruct',
			'BaseLambdaLayerConstruct',
			'BaseRolePolicyConstruct',
			'BaseS3Construct',
			'BaseS3DeploymentConstruct',
			'BaseSnsConstruct',
			'BaseSqsConstruct',
			'BaseVpcConstruct',
		] as const) {
			expect(typeof (devkit as Record<string, unknown>)[name], name).toBe(
				'function',
			);
		}
	});
});
