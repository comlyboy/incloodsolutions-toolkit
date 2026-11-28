import { CfnOutput, RemovalPolicy } from 'aws-cdk-lib';
import {
	ManagedPolicy,
	PolicyStatement,
	PolicyStatementProps,
	Role,
	RoleProps,
} from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

import { IBaseCdkConstructProps } from '../../types';
import { debugLog } from '../debug-log';

/**
 * Props for BaseRolePolicyConstruct
 *
 * Provides configuration for:
 * - IAM role creation
 * - Inline policy statements
 */
interface IRolePolicyConstructProps extends Omit<
	IBaseCdkConstructProps<{
		/** IAM Role configuration options */
		readonly roleOptions: RoleProps;
	}>,
	'appName' | 'stage' | 'stackName'
> {
	/**
	 * Additional inline policies to attach to the role
	 *
	 * Each entry is converted into a PolicyStatement
	 */
	readonly policies?: PolicyStatementProps[];
}

/**
 * CDK construct for IAM Role with policies
 *
 * Responsibilities:
 * - Creates an IAM role with configurable options
 * - Applies a default AWS managed policy if none is provided
 * - Attaches optional inline policy statements
 * - Exposes the role ARN as a CloudFormation output
 */
export class BaseRolePolicyConstruct extends Construct {
	/** The created IAM Role instance */
	readonly role: Role;

	/**
	 * @param scope Parent construct
	 * @param id Unique construct identifier
	 * @param props Configuration for role and policies
	 */
	constructor(scope: Construct, id: string, props: IRolePolicyConstructProps) {
		super(scope, id);

		this.role = new Role(this, 'Default', {
			...props.options?.roleOptions,

			/**
			 * Managed policies attached to the role
			 * Defaults to AWSLambdaBasicExecutionRole if not provided
			 */
			managedPolicies: props.options?.roleOptions?.managedPolicies
				? props.options.roleOptions.managedPolicies
				: [
						ManagedPolicy.fromAwsManagedPolicyName(
							'service-role/AWSLambdaBasicExecutionRole',
						),
					],
		});

		/**
		 * Attach inline policy statements to the role
		 */
		if (props?.policies?.length) {
			props.policies.forEach((policy) => {
				this.role.addToPolicy(
					/**
					 * Inline policy statement
					 */
					new PolicyStatement(policy),
				);
				debugLog(
					props?.enableDebug,
					BaseRolePolicyConstruct.name,
					`Added policy statement to role: ${policy.actions?.join(', ')}`,
				);
			});
		}

		/**
		 * Apply removal policy (useful for non-production environments)
		 */
		debugLog(
			props?.enableDebug,
			BaseRolePolicyConstruct.name,
			`Created IAM role ${id}`,
			{ policyStatements: props?.policies?.length ?? 0 },
		);
		this.role.applyRemovalPolicy(RemovalPolicy.DESTROY);

		/**
		 * CloudFormation output exposing the role ARN
		 */
		new CfnOutput(this, 'RolePolicyArn', {
			value: this.role.roleArn,
		});
	}
}
