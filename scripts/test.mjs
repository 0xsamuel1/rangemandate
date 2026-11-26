import assert from 'node:assert/strict';
import fs from 'node:fs';
import solc from 'solc';
import ganache from 'ganache';
import {BrowserProvider,ContractFactory} from 'ethers';
const sources={'contracts/src/RangeMandateHook.sol':{content:fs.readFileSync('contracts/src/RangeMandateHook.sol','utf8')}};
const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{evmVersion:'shanghai',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}),{import(file){return {contents:fs.readFileSync(`node_modules/${file}`,'utf8')}}}));
assert.equal((compiled.errors??[]).filter(x=>x.severity==='error').length,0);
const chain=ganache.provider({logging:{quiet:true}});
try{
 const provider=new BrowserProvider(chain);
 const owner=await provider.getSigner(0), other=await provider.getSigner(1);
 const artifact=compiled.contracts['contracts/src/RangeMandateHook.sol'].RangeMandateHook;
 const factory=new ContractFactory(artifact.abi,artifact.evm.bytecode.object,owner);
 const hook=await factory.deploy(await owner.getAddress(),-900,900,240);await hook.waitForDeployment();
 await hook.validateRange(-300,300,60);
 const cases=[[-300,-300,60],[-960,300,60],[-60,60,60],[-301,300,60],[-300,300,0]];
 for(const args of cases)await assert.rejects(hook.validateRange(...args));
 await assert.rejects(hook.connect(other).bindVault.staticCall(await hook.getAddress()));
 await assert.rejects(hook.bindVault.staticCall(await other.getAddress()));
 await (await hook.bindVault(await hook.getAddress())).wait();
 await assert.rejects(hook.bindVault.staticCall(await hook.getAddress()));
 console.log('Passed 10 mandate checks: valid range, ordering, bounds, width, alignment, spacing, unauthorized binding, EOA binding, successful binding, immutable binding.');
}finally{await chain.disconnect();}
