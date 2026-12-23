import { App } from 'aws-cdk-lib';
import { FleetIntakeStack } from './fleet';
new FleetIntakeStack(new App(), 'AvenskyFleetIntake');
