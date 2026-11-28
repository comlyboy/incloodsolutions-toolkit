import { Function } from 'aws-cdk-lib/aws-lambda';
import { EventType, NotificationKeyFilter } from 'aws-cdk-lib/aws-s3';
import { LambdaDestination } from 'aws-cdk-lib/aws-s3-notifications';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';
import { BaseS3Construct, IBucketCdkConstructProps } from './s3-construct';

/**
 * Props for BaseS3Construct
 *
 * Provides configuration for creating an S3 bucket
 * with optional overrides for bucket properties.
 */
interface IS3TriggerConstructProps extends Omit<
	IBaseCdkConstructProps<{
		readonly bucketOptions: IBucketCdkConstructProps;
		readonly eventMapList: {
			readonly eventTypes: EventType[];
			readonly targetFunction: Function;
			readonly filters: NotificationKeyFilter[];
		}[];
	}>,
	'appName' | 'stackName'
> {}

/**
 * CDK construct for S3 bucket
 *
 * Responsibilities:
 * - Creates an S3 bucket with configurable options
 * - Applies a default removal policy if not provided
 * - Exposes the bucket ARN as a CloudFormation output
 */
export class BaseS3TriggerConstruct extends Construct {
	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for S3 bucket
	 */
	constructor(scope: Construct, id: string, props: IS3TriggerConstructProps) {
		super(scope, id);

		const { bucket, existingBucket } = new BaseS3Construct(this, 's3', {
			enableDebug: props?.enableDebug,
			options: props.options?.bucketOptions,
		});

		const targetBucket = bucket || existingBucket;

		props.options.eventMapList.forEach((map) => {
			// Also adds the lambda invoke permission, limited to this bucket and account.
			targetBucket.grantReadWrite(map.targetFunction);
			debugLog(
				props?.enableDebug,
				BaseS3TriggerConstruct.name,
				`Allowed ${map.targetFunction.node.id} to read and write the bucket`,
			);
			(map.eventTypes || [EventType.OBJECT_CREATED]).forEach((eventType) => {
				targetBucket.addEventNotification(
					eventType,
					new LambdaDestination(map.targetFunction),
					...(map.filters || []),
				);
				debugLog(
					props?.enableDebug,
					BaseS3TriggerConstruct.name,
					`${map.targetFunction.node.id} will be invoked on ${eventType}`,
				);
			});
		});
	}
}
