import { CfnOutput, RemovalPolicy } from 'aws-cdk-lib';
import { Function } from 'aws-cdk-lib/aws-lambda';
import { Topic, TopicProps } from 'aws-cdk-lib/aws-sns';
import {
	LambdaSubscription,
	LambdaSubscriptionProps,
} from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';

/**
 * Props for BaseSnsConstruct
 *
 * Provides configuration for:
 * - SNS topic creation
 * - Lambda subscriptions
 */
interface ISnsConstructProps extends Omit<
	IBaseCdkConstructProps<{
		/** SNS topic configuration options */
		readonly topicOptions: TopicProps;

		/**
		 * Lambda functions to subscribe to the topic
		 *
		 * Each function will receive messages published to the topic
		 */
		readonly targetFunctions: Function[];

		/**
		 * Settings applied to every Lambda subscription, such as `filterPolicy`,
		 * `filterPolicyWithMessageBody` or a `deadLetterQueue`
		 */
		readonly subscriptionOptions?: LambdaSubscriptionProps;
	}>,
	'appName' | 'stage' | 'stackName'
> {}

/**
 * CDK construct for SNS topic with Lambda subscriptions
 *
 * Responsibilities:
 * - Creates an SNS topic with configurable options (a FIFO topic's name gets a `.fifo` suffix
 *   when it lacks one)
 * - Subscribes one or more Lambda functions to the topic (with optional filter policy / dead-letter queue)
 * - Grants those functions permission to publish to the topic
 * - Applies a removal policy
 * - Exposes the topic ARN as a CloudFormation output
 */
export class BaseSnsConstruct extends Construct {
	/** The created SNS topic instance */
	readonly topic: Topic;

	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for topic and subscriptions
	 */
	constructor(scope: Construct, id: string, props: ISnsConstructProps) {
		super(scope, id);

		// Not 'Default' like the other constructs: `LambdaSubscription` creates its subscription
		// inside the function using the topic's id, and `<function>/Default` would get the same
		// CloudFormation logical id as the function itself.
		const topicOptions = props.options?.topicOptions;
		this.topic = new Topic(this, id, {
			...topicOptions,
			// FIFO topic names must end with '.fifo'
			topicName:
				topicOptions?.fifo &&
				topicOptions.topicName &&
				!topicOptions.topicName.endsWith('.fifo')
					? `${topicOptions.topicName}.fifo`
					: topicOptions?.topicName,
		});
		debugLog(
			props?.enableDebug,
			BaseSnsConstruct.name,
			`Created SNS topic ${topicOptions?.topicName ?? id}`,
			{ fifo: topicOptions?.fifo ?? false },
		);
		debugLog(
			props?.enableDebug,
			BaseSnsConstruct.name,
			`Created SNS topic ${topicOptions?.topicName ?? id}`,
			{ fifo: topicOptions?.fifo ?? false },
		);

		/**
		 * Attach Lambda subscriptions to the topic
		 */
		if (props.options?.targetFunctions?.length) {
			props.options.targetFunctions.forEach((targetFunction) => {
				/** Lets the function publish to the topic it is subscribed to */
				this.topic.grantPublish(targetFunction);
				debugLog(
					props?.enableDebug,
					BaseSnsConstruct.name,
					`Subscribed ${targetFunction.node.id} to the topic and allowed it to publish`,
					{ subscriptionOptions: props.options?.subscriptionOptions ?? {} },
				);

				this.topic.addSubscription(
					/**
					 * Lambda subscription target
					 * Note: Each target function is added to the topic as a separate subscription, allowing multiple functions to receive messages from the same topic.
					 */
					new LambdaSubscription(
						targetFunction,
						props.options?.subscriptionOptions,
					),
				);
			});
		}

		/**
		 * Apply removal policy (useful for non-production environments)
		 */
		this.topic.applyRemovalPolicy(RemovalPolicy.DESTROY);

		/**
		 * CloudFormation output exposing the topic ARN
		 */
		new CfnOutput(this, 'SnsTopicArn', {
			value: this.topic.topicArn,
		});
	}
}
