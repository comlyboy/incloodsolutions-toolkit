import { CfnOutput } from 'aws-cdk-lib';
import { Vpc, VpcProps } from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';

/**
 * Props for BaseVpcConstruct
 *
 * Provides configuration for creating a VPC.
 */
interface IVpcConstructProps extends Omit<
	IBaseCdkConstructProps<{
		/** VPC configuration options */
		readonly vpcOptions?: VpcProps;
	}>,
	'appName' | 'stage' | 'stackName'
> {}

/**
 * CDK construct for Virtual Private Cloud (VPC)
 *
 * Responsibilities:
 * - Creates a VPC with configurable options
 * - Exposes the VPC ARN as a CloudFormation output
 */
export class BaseVpcConstruct extends Construct {
	/** The created VPC instance */
	readonly vpc: Vpc;

	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for VPC
	 */
	constructor(scope: Construct, id: string, props: IVpcConstructProps) {
		super(scope, id);

		this.vpc = new Vpc(this, 'Default', {
			...(props.options?.vpcOptions || {}),
		});
		debugLog(props?.enableDebug, BaseVpcConstruct.name, `Created VPC ${id}`, {
			maxAzs: props.options?.vpcOptions?.maxAzs,
			natGateways: props.options?.vpcOptions?.natGateways,
		});

		/**
		 * CloudFormation output exposing the VPC ARN
		 */
		new CfnOutput(this, 'VpcArn', {
			value: this.vpc.vpcArn,
		});
	}
}
