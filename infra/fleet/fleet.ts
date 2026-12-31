import { Aws, CfnOutput, CfnParameter, Stack } from 'aws-cdk-lib';
import { CfnRole } from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
export function archiveKeys(
  request = JSON.parse(readFileSync(resolve(root, 'scripts/assets/fleet-publish-request.json'), 'utf8')),
  catalog = readFileSync(resolve(root, 'scripts/assets/fleet-pack-catalog.json'), 'utf8')
): string[] {
  const hash = createHash('sha256').update(catalog.replace(/\r\n/g, '\n')).digest('hex');
  if (request?.publish !== true || request.manifest !== hash ||
      !Array.isArray(request.packs) || request.packs.length !== 2 ||
      new Set(request.packs).size !== 2 ||
      !request.packs.every((x: unknown) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x))) {
    throw new Error('Invalid or unapproved fleet release');
  }
  return request.packs.map((digest: string) => 'staging/objects/' + digest);
}

export class FleetIntakeStack extends Stack {
  constructor(scope: Construct, id: string) {
    super(scope, id, { env: { region: 'us-west-2' } });
    const sender = new CfnParameter(this, 'SenderRoleName', {
      type: 'String', allowedPattern: '[A-Za-z0-9+=,.@_-]{1,64}',
      description: 'Existing same-account operator role name (root path). No default trust.'
    });
    const resources = archiveKeys().map(key => 'arn:' + Aws.PARTITION + ':s3:::caring-vegan/' + key);
    const role = new CfnRole(this, 'ArchiveSender', {
      description: 'Avensky private fleet intake for two approved archives',
      maxSessionDuration: 3600,
      assumeRolePolicyDocument: {
        Version: '2012-10-17',
        Statement: [{
          Effect: 'Allow', Action: 'sts:AssumeRole',
          Principal: { AWS: 'arn:' + Aws.PARTITION + ':iam::' + Aws.ACCOUNT_ID + ':role/' + sender.valueAsString }
        }]
      },
      policies: [{
        policyName: 'PrivateFleetIntake',
        policyDocument: {
          Version: '2012-10-17',
          Statement: [
            { Effect: 'Allow', Action: 's3:GetObject', Resource: resources },
            { Effect: 'Allow', Action: 's3:PutObject', Resource: resources,
              Condition: { StringEquals: { 's3:if-none-match': '*', 's3:x-amz-acl': 'bucket-owner-full-control' } } },
            { Effect: 'Allow', Action: 's3:PutObjectAcl', Resource: resources,
              Condition: { StringEquals: { 's3:x-amz-acl': 'bucket-owner-full-control' } } }
          ]
        }
      }]
    });
    new CfnOutput(this, 'SenderRoleArn', { value: role.attrArn });
  }
}
