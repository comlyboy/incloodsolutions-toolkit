import { CfnOutput, RemovalPolicy } from 'aws-cdk-lib';
import { Rule, RuleProps } from 'aws-cdk-lib/aws-events';
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets';
import { Function } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';

/**
 * Props for BaseEventBridgeConstruct
 *
 * Provides configuration for:
 * - EventBridge rule creation
 * - Target Lambda functions
 */
interface IEventBridgeConstructProps extends Omit<
	IBaseCdkConstructProps<{
		/** Lambda functions to be triggered by the rule */
		readonly targetFunctions: Function[];

		/** EventBridge rule configuration */
		readonly eventBridgeOptions: RuleProps;
	}>,
	'appName' | 'stackName'
> {}

/**
 * CDK construct for EventBridge rule
 *
 * Responsibilities:
 * - Creates an EventBridge rule with configurable options
 * - Attaches one or more Lambda targets
 * - Applies a removal policy
 * - Exposes the rule ARN as a CloudFormation output
 */
export class BaseEventBridgeConstruct extends Construct {
	/** The created EventBridge rule instance */
	readonly eventSchedule: Rule;

	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for rule and target functions
	 */
	constructor(scope: Construct, id: string, props: IEventBridgeConstructProps) {
		super(scope, id);

		this.eventSchedule = new Rule(this, 'Default', {
			...props.options?.eventBridgeOptions,

			/** Default description if not explicitly provided */
			description:
				props?.options?.eventBridgeOptions?.description ||
				'An Event-bridge rule',
		});
		debugLog(
			props?.enableDebug,
			BaseEventBridgeConstruct.name,
			`Created EventBridge rule ${props?.options?.eventBridgeOptions?.ruleName ?? id}`,
		);

		/**
		 * Attach Lambda targets to the rule
		 */
		if (props.options?.targetFunctions?.length) {
			props.options.targetFunctions.forEach((targetFunction) => {
				this.eventSchedule.addTarget(
					/**
					 * Lambda target integration
					 * Note: Each target function is added to the rule as a separate target, allowing multiple functions to be triggered by the same rule.
					 */
					new LambdaFunction(targetFunction),
				);
				debugLog(
					props?.enableDebug,
					BaseEventBridgeConstruct.name,
					`Added Lambda target ${targetFunction.node.id} to the rule`,
				);
			});
		}

		/**
		 * Apply removal policy (useful for non-production environments)
		 */
		// if (props?.stage !== 'production') {
		// }
		this.eventSchedule.applyRemovalPolicy(RemovalPolicy.DESTROY);

		/**
		 * CloudFormation output exposing the rule ARN
		 */
		new CfnOutput(this, 'EventBridgeArn', {
			value: this.eventSchedule.ruleArn,
		});
	}
}
