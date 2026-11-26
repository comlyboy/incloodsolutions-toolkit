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
		/** WebSocket API configuration options */
		readonly webSocketApiOptions: WebSocketApiProps;

		/** WebSocket stage configuration options */
		readonly webSocketStageOptions: WebSocketStageProps;
	}>,
	'appName' | 'stage' | 'stackName'
> {

	readonly handlerFunctions: Function;

	readonly routes: {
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

}

/**
 * CDK construct for WebSocket API Gateway
 *
 * Responsibilities:
 * - Creates a WebSocket API with lifecycle route integrations
 * - Registers a custom message route
 * - Deploys a stage with auto-deploy enabled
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
			...props.options.webSocketApiOptions,

			/**
			 * Route for connection establishment ($connect)
			 */
			connectRouteOptions: {
				...props.options.webSocketApiOptions.connectRouteOptions,
				integration: new WebSocketLambdaIntegration(
					'connectIntegration',
					props.handlerFunctions
				)
			},

			/**
			 * Route for disconnection events ($disconnect)
			 */
			disconnectRouteOptions: {
				...props.options.webSocketApiOptions.disconnectRouteOptions,
				integration: new WebSocketLambdaIntegration(
					'disconnectIntegration',
					props.handlerFunctions,
				),
			},

			/**
			 * Default route for unmatched messages ($default)
			 */
			defaultRouteOptions: {
				...props.options.webSocketApiOptions.connectRouteOptions,
				integration: new WebSocketLambdaIntegration(
					'defaultIntegration',
					props.handlerFunctions,
				),
			},
		});

		/**
		 * Custom message route (e.g. "notifications")
		 */
		props?.routes.forEach((route) => {
			this.socketApi.addRoute(route.path, {
				...route.options || {},
				integration: route?.options?.integration || new WebSocketLambdaIntegration(
					'routesIntegration', props.handlerFunctions
				),
			});
		});

		/**
		 * WebSocket stage deployment
		 * Auto-deploy ensures changes are immediately available
		 */
		const webSocketStage = new WebSocketStage(this, `${id}Stage`, {
			...props.options?.webSocketStageOptions,
			webSocketApi: this.socketApi,
			autoDeploy: true,
		});

		/**
		 * CloudFormation output exposing WebSocket endpoint URL
		 */
		new CfnOutput(this, 'WebSocketURL', {
			value: webSocketStage.url,
		});
	}
}
