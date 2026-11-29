import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Wallet, JsonRpcProvider, ContractFactory, Contract, AbiCoder, concat, keccak256, getCreate2Address, zeroPadValue, toBeHex } from 'ethers';

const provider = new JsonRpcProvider('https://sepolia.unichain.org', undefined, { cacheTimeout: -1 });
assert.equal((await provider.getNetwork()).chainId, 1301n);
const owner = new Wallet(process.env.TESTNET_DEPLOYER_KEY, provider);
const manager = { target: '0x00b036b58a818b1bc34d502d3fe730db729e62ac' };
assert.notEqual(await provider.getCode(manager.target), '0x', 'PoolManager missing');
assert.ok(await provider.getBalance(owner.address) > 0n, 'Fund the deployer with Unichain Sepolia ETH');
const curator = owner;
const compiled=JSON.parse(fs.readFileSync('artifacts/contracts.json'));
const artifact=(file,name)=>compiled[file][name];
async function deploy(file,name,args=[]){const a=artifact(file,name);const c=await new ContractFactory(a.abi,a.evm.bytecode.object,owner).deploy(...args);await c.waitForDeployment();return c;}
const ta=await deploy('contracts/test/IntegrationSupport.sol','DemoToken',['DEMO-A']);
const tb=await deploy('contracts/test/IntegrationSupport.sol','DemoToken',['DEMO-B']);
const tokens=[ta,tb].sort((a,b)=>a.target.toLowerCase().localeCompare(b.target.toLowerCase()));
const factory=await deploy('contracts/src/MandateFactory.sol','MandateFactory');
const hookArtifact=artifact('contracts/src/RangeMandateHook.sol','RangeMandateHook');
const init=concat(['0x'+hookArtifact.evm.bytecode.object,AbiCoder.defaultAbiCoder().encode(['address','int24','int24','int24'],[manager.target,-900,900,240])]);
const initHash = keccak256(init);
let salt,hookAddress;
for(let i=0;;i++){salt=zeroPadValue(toBeHex(i),32);hookAddress=getCreate2Address(factory.target,salt,initHash);if((BigInt(hookAddress)&0x3fffn)===0x800n)break;}
const config=[manager.target,tokens[0].target,tokens[1].target,await curator.getAddress(),-900,900,240,60,3000,60,2n**96n];
const receipt=await(await factory.create(salt,config,{gasLimit:12000000})).wait();
const event=receipt.logs.map(log=>{try{return factory.interface.parseLog(log)}catch{return null}}).find(log=>log?.name==='VaultCreated');
const vault=new Contract(event.args.vault,artifact('contracts/src/MandateVault.sol','MandateVault').abi,owner);
assert.equal(event.args.hook,hookAddress);
assert.equal(await vault.depositor(), owner.address);
for (const address of [vault.target, hookAddress]) assert.notEqual(await provider.getCode(address), '0x');
const report = {chainId:1301, manager:manager.target, factory:factory.target, hook:hookAddress, vault:vault.target, tokens:tokens.map(token=>token.target), depositor:owner.address, curator:owner.address, transaction:receipt.hash};
console.log(JSON.stringify(report, null, 2));
fs.writeFileSync('artifacts/unichain-sepolia.json', JSON.stringify(report, null, 2));
