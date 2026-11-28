import { CfnOutput } from 'aws-cdk-lib';
import {
	WebSocketApi,
	WebSocketApiProps,
	WebSocketRouteOptions,
	WebSocketStage,
	WebSocketStageProps,
} from 'aws-cdk-lib/aws-apigatewayv2';
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { Function } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';

/**
 * Props for BaseApiGatewayWebSocketConstruct
 *
 * Provides configuration for:
 * - WebSocket API (API Gateway v2)
 * - WebSocket stage
 * - Route handlers for lifecycle events
 */
interface IApiGatewayWebsocketConstructProps extends Omit<
	IBaseCdkConstructProps<{
		readonly targetFunction: Function;

		/** WebSocket API configuration options */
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
	}>,
	'appName'
> {}

/**
 * CDK construct for WebSocket API Gateway
 *
 * Responsibilities:
 * - Creates a WebSocket API with lifecycle route integrations
 * - Registers a custom message route
 * - Grants the target function `execute-api:ManageConnections` so it can reply to clients
 * - Deploys a stage with auto-deploy enabled (`stageName` defaults to `stage`, then `'default'`)
 * - Exposes WebSocket endpoint URL as a CloudFormation output
 */
export class BaseApiGatewayWebSocketConstruct extends Construct {
	/** The created WebSocket API instance */
	readonly socketApi: WebSocketApi;

	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for API, stage, and route handlers
	 */
	constructor(
		scope: Construct,
		id: string,
		props: IApiGatewayWebsocketConstructProps,
	) {
		super(scope, id);

		this.socketApi = new WebSocketApi(this, 'Default', {
			...(props.options?.webSocketApiOptions || {}),
			apiName:
				props.options?.webSocketApiOptions?.apiName || `${props.stackName}-ws`,

			/** Default WebSocket description if not provided */
			description:
				props?.options?.webSocketApiOptions?.description ||
				'This is an WebSocket API using CDK',

			/**
			 * Route for connection establishment ($connect)
			 */
			connectRouteOptions: {
				...(props.options?.webSocketApiOptions?.connectRouteOptions || {}),
				integration:
					props.options?.webSocketApiOptions?.connectRouteOptions
						?.integration ||
					new WebSocketLambdaIntegration(
						'connectIntegration',
						props.options?.targetFunction,
					),
			},

			/**
			 * Route for disconnection events ($disconnect)
			 */
			disconnectRouteOptions: {
				...(props.options?.webSocketApiOptions?.disconnectRouteOptions || {}),
				integration:
					props.options?.webSocketApiOptions?.disconnectRouteOptions
						?.integration ||
					new WebSocketLambdaIntegration(
						'disconnectIntegration',
						props.options?.targetFunction,
					),
			},

			/**
			 * Default route for unmatched messages ($default)
			 */
			defaultRouteOptions: {
				...(props.options?.webSocketApiOptions?.defaultRouteOptions || {}),
				integration:
					props.options?.webSocketApiOptions?.defaultRouteOptions
						?.integration ||
					new WebSocketLambdaIntegration(
						'defaultIntegration',
						props.options?.targetFunction,
					),
			},
		});
		debugLog(
			props?.enableDebug,
			BaseApiGatewayWebSocketConstruct.name,
			`Created WebSocket API ${props.options?.webSocketApiOptions?.apiName ?? `${props.stackName}-ws`} with $connect, $disconnect and $default routes`,
		);

		/**
		 * Custom message route (e.g. "notifications")
		 */
		(props?.options?.routes || []).forEach((route) => {
			this.socketApi.addRoute(route.path, {
				...(route.options || {}),
				integration:
					route?.options?.integration ||
					new WebSocketLambdaIntegration(
						`${route.path}RouteIntegration`,
						props.options?.targetFunction,
					),
			});
			debugLog(
				props?.enableDebug,
				BaseApiGatewayWebSocketConstruct.name,
				`Added WebSocket route ${route.path}`,
			);
		});

		/**
		 * WebSocket stage deployment
		 * Auto-deploy ensures changes are immediately available
		 */
		const webSocketStage = new WebSocketStage(this, `${id}Stage`, {
			/** Stage name falls back to the deployment stage, then 'default' */
			stageName: props.stage || 'default',
			autoDeploy: props.options?.webSocketStageOptions?.autoDeploy || true,
			...(props.options?.webSocketStageOptions || {}),
			webSocketApi: this.socketApi,
		});
		debugLog(
			props?.enableDebug,
			BaseApiGatewayWebSocketConstruct.name,
			`Deployed WebSocket stage ${webSocketStage.stageName}`,
		);

		/**
		 * Lets the function push messages to, and close, connected clients
		 * (`execute-api:ManageConnections` on the API's `@connections` resource)
		 */
		this.socketApi.grantManageConnections(props.options?.targetFunction);

		/**
		 * CloudFormation output exposing WebSocket endpoint URL
		 */
		new CfnOutput(this, 'WebSocketURL', {
			value: webSocketStage.url,
		});
	}
}
