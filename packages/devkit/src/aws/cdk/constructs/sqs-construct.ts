import { CfnOutput, RemovalPolicy } from 'aws-cdk-lib';
import {
	EventSourceMapping,
	EventSourceMappingProps,
	Function,
} from 'aws-cdk-lib/aws-lambda';
import { Queue, QueueProps } from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';

/**
 * Props for BaseSqsConstruct
 *
 * Provides configuration for:
 * - SQS queue creation
 * - Lambda event source mappings
 */
interface ISqsConstructProps extends Omit<
	IBaseCdkConstructProps<{
		/** Configuration options for the SQS queue */
		readonly queueOptions?: QueueProps;

		/**
		 * Configuration for Lambda event source mapping
		 *
		 * Note:
		 * `eventSourceArn` and `target` are managed internally
		 */
		readonly eventSourceMappingOptions?: Omit<
			EventSourceMappingProps,
			'eventSourceArn' | 'target'
		>;
	}>,
	'appName' | 'stage' | 'stackName'
> {
	/**
	 * Lambda functions to be triggered by SQS messages
	 *
	 * Each function will be connected via an event source mapping
	 */
	readonly targetFunctions?: Function[];
}

/**
 * CDK construct for SQS queue with Lambda integration
 *
 * Responsibilities:
 * - Creates an SQS queue with configurable options (a FIFO queue's name gets a `.fifo` suffix
 *   when it lacks one)
 * - Attaches one or more Lambda consumers via event source mappings and grants them permission
 *   to consume messages
 * - Applies default retry behaviour
 * - Exposes the queue ARN as a CloudFormation output
 */
export class BaseSqsConstruct extends Construct {
	/** The created SQS queue instance */
	readonly queue: Queue;

	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for queue and Lambda consumers
	 */
	constructor(scope: Construct, id: string, props: ISqsConstructProps) {
		super(scope, id);

		this.queue = new Queue(this, 'Default', {
			...props?.options?.queueOptions,

			// FIFO queue names must end with '.fifo'
			queueName:
				props?.options?.queueOptions?.fifo &&
				props.options.queueOptions.queueName &&
				!props.options.queueOptions.queueName.endsWith('.fifo')
					? `${props.options.queueOptions.queueName}.fifo`
					: props?.options?.queueOptions?.queueName,

			/**
			 * Removal policy applied to the queue
			 * Defaults to DESTROY if not explicitly defined
			 */
			removalPolicy:
				props?.options?.queueOptions?.removalPolicy || RemovalPolicy.DESTROY,
		});
		debugLog(
			props?.enableDebug,
			BaseSqsConstruct.name,
			`Created SQS queue ${props?.options?.queueOptions?.queueName ?? id}`,
			{ fifo: props?.options?.queueOptions?.fifo ?? false },
		);

		/**
		 * Attach Lambda event source mappings for queue consumption
		 */
		if (props?.targetFunctions?.length) {
			props.targetFunctions.forEach((targetFunction, index) => {
				/** Lets the function read, delete and inspect messages, which the mapping needs */
				this.queue.grantConsumeMessages(targetFunction);
				debugLog(
					props?.enableDebug,
					BaseSqsConstruct.name,
					`Allowed ${targetFunction.node.id} to consume the queue`,
				);

				new EventSourceMapping(this, `${id}-eventSourceMap${index + 1}`, {
					...props?.options?.eventSourceMappingOptions,

					/** Target Lambda function */
					target: targetFunction,

					/** Source SQS queue ARN */
					eventSourceArn: this.queue.queueArn,

					/**
					 * Retry attempts for failed batch processing
					 * Defaults to 3 if not explicitly defined
					 */
					retryAttempts:
						props?.options?.eventSourceMappingOptions?.retryAttempts || 3,
				});
			});
		}

		/**
		 * CloudFormation output exposing the SQS queue ARN
		 */
		new CfnOutput(this, 'SqsQueueArn', {
			value: this.queue.queueArn,
		});
	}
}
