import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { archiveKeys, FleetIntakeStack } from './fleet';
import { createHash } from 'node:crypto';

test('only creates a sender role with one specified same-account principal', () => {
  const stack = new FleetIntakeStack(new App(), 'Test');
  const template = Template.fromStack(stack).toJSON();
  assert.equal(stack.region, 'us-west-2');
  assert.deepEqual(Object.keys(template.Resources), ['ArchiveSender']);
  const role = template.Resources.ArchiveSender;
  assert.equal(role.Type, 'AWS::IAM::Role');
  assert.equal(template.Parameters.SenderRoleName.Default, undefined);
  const trust = role.Properties.AssumeRolePolicyDocument.Statement;
  assert.equal(trust.length, 1);
  assert.equal(trust[0].Action, 'sts:AssumeRole');
  const principal = JSON.stringify(trust[0].Principal);
  assert.match(principal, /AWS::AccountId/);
  assert.match(principal, /SenderRoleName/);
  assert.ok(!principal.includes('*'));
  const grants = role.Properties.Policies[0].PolicyDocument.Statement;
  assert.deepEqual(grants.map((x: {Action: string}) => x.Action),
    ['s3:GetObject', 's3:PutObject', 's3:PutObjectAcl']);
  for (const grant of grants) {
    assert.equal(grant.Resource.length, 2);
    assert.ok(!JSON.stringify(grant.Resource).includes('*'));
    for (const key of archiveKeys()) assert.ok(JSON.stringify(grant.Resource).includes('caring-vegan/'+key));
  }
  assert.equal(grants[1].Condition.StringEquals['s3:if-none-match'], '*');
  for (const grant of grants.slice(1)) {
    assert.equal(grant.Condition.StringEquals['s3:x-amz-acl'], 'bucket-owner-full-control');
  }
});

test('rejects stale manifests, duplicate, wildcard and unapproved requests', () => {
  const manifest = createHash('sha256').update('test').digest('hex');
  const packs = ['a'.repeat(64), 'b'.repeat(64)];
  const req = {manifest, packs, publish:true};
  assert.equal(archiveKeys(req,'test').length,2);
  assert.throws(() => archiveKeys(req,'different'));
  for (const bad of [{publish:false},{packs:['*',packs[0]]},{packs:[packs[0],packs[0]]},{packs:[]}]) {
    assert.throws(() => archiveKeys({...req,...bad},'test'));
  }
});
